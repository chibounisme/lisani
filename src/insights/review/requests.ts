import type { Language } from "../../i18n/languages";
import {
  type Assessment,
  astra,
  type Call,
  type Range,
  type Reviewer,
  type ReviewResult,
} from "../../records/call";
import { addRange, intersects, missingRanges } from "../../records/intervals";
import { including, microphoneRanges, missingAudio, resume, windows } from "./coverage";
import { distinctFindings, supported, verdict } from "./evidence";

export type Options = {
  model: Reviewer;
  language: Language;
  revision: number;
  video: boolean;
  reject?: (error: unknown, revision: number) => void;
};

type Selection = Pick<Options, "model" | "language" | "video">;

export function requestScope(call: Call, options: Selection) {
  if (!canReview(call, options.model)) return "unavailable";
  const review = begin(call, options);
  if (!windows(call, review).length) return "unavailable";
  return review.checked.length ? "resume" : "full";
}

export function begin(call: Call, options: Selection): Assessment {
  const { model, language } = options;
  const video = options.video && model === astra && call.reviewVideo && call.video;
  const prior = call.review;
  if (
    prior &&
    prior.model === model &&
    prior.language === language &&
    prior.video === video &&
    prior.version === 1 &&
    prior.state !== "stale" &&
    prior.state !== "complete" &&
    (prior.missing.length || prior.audioMissing?.length)
  ) {
    return resume(prior, call.durationMs);
  }
  return {
    state: "pending",
    language,
    model,
    version: 1,
    checked: [],
    missing: [[0, call.durationMs]],
    video,
    findings: [],
    videoFrames: [],
    audioRanges: [],
  };
}

export function canReview(call: Call, model: Reviewer) {
  return (
    call.durationMs > 0 &&
    (model !== astra || !!microphoneRanges(call).length) &&
    call.turns.some((t) => t.speaker === "you" && (model === astra || !!t.text))
  );
}

export function request(
  call: Call,
  review: Assessment,
  revision: number,
  jobId: string,
  range: Range,
) {
  const [startMs, endMs] = range;
  const measurements = [
    ...call.measures.map(({ kind, startMs, endMs }) => ({ kind, startMs, endMs })),
    ...(call.playbackMatches ?? []).map(([startMs, endMs]) => ({
      kind: "overlap",
      startMs,
      endMs,
    })),
    ...call.moments
      .filter((m) => ["pause", "filler", "repeat"].includes(m.kind))
      .map(({ kind, startMs, endMs }) => ({ kind, startMs, endMs })),
    ...call.gaps
      .filter((g) => g.track === "you")
      .map(({ startMs, endMs }) => ({ kind: "gap", startMs, endMs })),
    ...(review.video
      ? missingRanges(0, call.durationMs, call.ranges.camera).map(([startMs, endMs]) => ({
          kind: "cameraOff",
          startMs,
          endMs,
        }))
      : []),
  ].filter((m) => m.startMs >= 0 && m.startMs < m.endMs && m.endMs <= call.durationMs);
  const video =
    !!review.video &&
    call.ranges.camera.some(([a, b]) => intersects({ startMs, endMs }, { startMs: a, endMs: b }));
  const checked = including(call, review, range);
  const complete =
    call.status === "complete" &&
    call.turns.some((t) => t.speaker === "partner") &&
    call.turns.every((t) => !!t.text.trim()) &&
    !call.gaps.some((g) => g.track !== "camera") &&
    !missingRanges(0, call.durationMs, checked).length;
  return {
    jobId,
    callId: call.id,
    revision,
    model: review.model,
    language: review.language,
    scene: call.scene,
    turns: call.turns.map(({ id, speaker, text, startMs, endMs }) => ({
      id,
      speaker,
      text,
      startMs,
      endMs,
    })),
    startMs,
    endMs,
    durationMs: call.durationMs,
    confirmed: true,
    complete,
    video,
    measurements,
    usageId: call.usageId,
  };
}

export function applyResult(
  call: Call,
  review: Assessment,
  range: Range,
  result: ReviewResult,
  complete: boolean,
) {
  const { findings, frames } = supported(call, result, review.model, ...range);
  const checked = including(call, review, range);
  const missing = missingRanges(0, call.durationMs, checked);
  const audioRanges = review.audioRanges?.slice() ?? [];
  if (review.model === astra) {
    for (const [start, end] of result.audioRanges ?? []) {
      addRange(audioRanges, Math.max(start, range[0]), Math.min(end, range[1]), 0);
    }
  }
  const audioMissing = review.model === astra ? missingAudio(call, checked, audioRanges) : [];
  const blocked = audioMissing.length > 0 || (complete && result.complete !== true);
  const conclude = complete && !blocked && !missing.length;
  return {
    ...review,
    checked,
    missing,
    audioRanges,
    audioMissing,
    issue: blocked ? ("media" as const) : review.issue,
    findings: distinctFindings([...review.findings, ...findings]).sort(
      (a, b) => a.startMs - b.startMs,
    ),
    videoFrames: [...new Set([...review.videoFrames, ...frames])].sort((a, b) => a - b),
    goal: conclude ? verdict(call, result.goal) : undefined,
    clarity: conclude ? verdict(call, result.clarity) : undefined,
    relevance: conclude ? verdict(call, result.relevance) : undefined,
  };
}
