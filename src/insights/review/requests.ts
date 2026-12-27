import type { Language } from "../../i18n/languages";
import {
  type Assessment,
  astra,
  type Call,
  knownReviewVersion,
  type Range,
  type Reviewer,
  type ReviewResult,
  reviewVersion,
} from "../../records/call";
import { addRange, intersects, missingRanges } from "../../records/intervals";
import {
  including,
  microphoneRanges,
  missingAudio,
  resume,
  reviewedAudio,
  sourceGap,
  windows,
} from "./coverage";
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
    !!prior.video === video &&
    knownReviewVersion(prior.version) &&
    prior.state !== "stale" &&
    prior.state !== "complete" &&
    (prior.missing.length || prior.audioMissing?.length)
  ) {
    const pending = resume(prior, call.durationMs);
    const { findings, frames } = supported(call, pending, model, 0, call.durationMs, prior.version);
    return {
      ...pending,
      version: reviewVersion,
      video,
      findings,
      videoFrames: frames,
      goal: undefined,
      clarity: undefined,
      relevance: undefined,
    };
  }
  return {
    state: "pending",
    language,
    model,
    version: reviewVersion,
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
    call.turns.some((t) => t.speaker === "you" && (model === astra || !!t.text.trim()))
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
    ...call.measures
      .filter((m) => m.kind !== "pause")
      .map(({ kind, startMs, endMs }) => ({ kind, startMs, endMs })),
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
    !sourceGap(call, review.model === astra ? microphoneRanges(call) : undefined) &&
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
  const active = { ...call, review };
  const { findings, frames } = supported(active, result, review.model, ...range);
  const checked = including(call, review, range);
  const missing = missingRanges(0, call.durationMs, checked);
  const audio = review.audioRanges?.slice() ?? [];
  if (review.model === astra) {
    for (const [start, end] of result.audioRanges ?? []) {
      addRange(audio, Math.max(start, range[0]), Math.min(end, range[1]), 0);
    }
  }
  const audioRanges = review.model === astra ? reviewedAudio(call, audio) : [];
  const audioMissing = review.model === astra ? missingAudio(call, checked, audioRanges) : [];
  const blocked = audioMissing.length > 0 || (complete && result.complete !== true);
  const conclude =
    complete &&
    !blocked &&
    !review.issue &&
    !missing.length &&
    !sourceGap(call, review.model === astra ? microphoneRanges(call) : undefined);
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
    goal: conclude ? verdict(active, result.goal, "goal", reviewVersion) : undefined,
    clarity: conclude ? verdict(active, result.clarity, "clarity", reviewVersion) : undefined,
    relevance: conclude ? verdict(active, result.relevance, "relevance", reviewVersion) : undefined,
  };
}
