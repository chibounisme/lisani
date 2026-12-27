import { reconcileCoverage, wholeCall } from "../insights/review/coverage";
import { supported, verdict } from "../insights/review/evidence";
import { addUntranscribed, localMoments } from "../insights/speech/local";
import { bookmarks } from "./bookmarks";
import type { Call, Range } from "./call";
import { addRange, covers, missingRanges } from "./intervals";

export function recover(record: Call): Call {
  const call = { ...record, ranges: { ...record.ranges } };
  call.durationMs = Math.max(call.durationMs, call.recoveredDurationMs ?? 0);
  if (call.recoveredRanges) {
    for (const track of ["you", "partner"] as const) {
      const coverage = call.recoveredRanges[track] ?? [];
      for (const [a, b] of call.ranges[track]) {
        for (const [startMs, endMs] of missingRanges(a, b, coverage)) {
          if (endMs - startMs > 1)
            call.gaps = [...call.gaps, { track, startMs, endMs, reason: "missing" }];
        }
      }
      call.ranges[track] = coverage;
    }
  }
  if (call.recoveredCameraMs) {
    const camera: Range[] = [];
    for (const t of call.recoveredCameraMs) addRange(camera, t, t + 1, 300);
    for (const [a, b] of call.ranges.camera) {
      for (const [startMs, endMs] of missingRanges(a, b, camera)) {
        if (endMs - startMs > 200)
          call.gaps = [...call.gaps, { track: "camera", startMs, endMs, reason: "missing" }];
      }
    }
    call.ranges.camera = camera;
    call.video = !!camera.length;
  }
  if (call.status === "live" || call.gaps.some((g) => g.track !== "camera"))
    call.status = "partial";
  const turns = addUntranscribed(call);
  if (turns.length !== call.turns.length) call.turns = turns;
  Object.assign(call, localMoments(call));
  const recorded = call.recoveredCameraMs && new Set(call.recoveredCameraMs);
  for (const key of ["review", "previousReview"] as const) {
    const saved = call[key];
    if (!saved) continue;
    const review = reconcileCoverage(call, saved);
    const source = { ...call, review };
    const whole = wholeCall(source, review);
    const state =
      review.state === "pending" || (review.state === "complete" && !whole)
        ? "partial"
        : review.state;
    const videoFrames = review.videoFrames.filter((t) => !recorded || recorded.has(t));
    const { findings, frames } = supported(
      source,
      { ...review, videoFrames },
      review.model,
      0,
      call.durationMs,
      review.version,
    );
    function outcome(kind: "goal" | "clarity" | "relevance") {
      const value = review[kind];
      if (whole && value) return verdict(source, value, kind, review.version);
    }
    call[key] = {
      ...review,
      findings,
      videoFrames: frames,
      state,
      goal: outcome("goal"),
      clarity: outcome("clarity"),
      relevance: outcome("relevance"),
    };
  }
  if (call.recoveredRanges) {
    const audio = call.recoveredRanges;
    call.takes = call.takes.filter((t) =>
      covers(audio[t.track] ?? [], { startMs: 0, endMs: t.durationMs }),
    );
  }
  call.moments = bookmarks(
    call,
    record.previousReview ?? record.review,
    call.previousReview ?? call.review,
  );
  delete call.recoveredRanges;
  delete call.recoveredCameraMs;
  delete call.recoveredDurationMs;
  const removed = call.trimmedTracks && new Set(call.trimmedTracks);
  delete call.trimmedTracks;
  return withoutTracks(call, removed);
}

export function withoutTracks(record: Call, tracks?: Set<string>): Call {
  if (!tracks?.size) return record;
  const call = { ...record, takes: record.takes.filter((t) => !tracks.has(t.track)) };
  if (tracks.has("camera")) {
    call.ranges = { ...call.ranges, camera: [] };
    call.video = false;
    call.reviewVideo = false;
    call.gaps = call.gaps.filter((g) => g.track !== "camera");
    call.moments = call.moments.filter(
      (m) => m.kind !== "movement" && !m.id.includes("-movement-"),
    );
    call.decisions = Object.fromEntries(
      Object.entries(call.decisions).filter(([id]) => !id.includes("-movement-")),
    );
    for (const key of ["review", "previousReview"] as const) {
      const review = call[key];
      if (!review) continue;
      call[key] = {
        ...review,
        video: false,
        videoFrames: [],
        findings: review.findings.filter((f) => f.kind !== "movement"),
      };
    }
  }
  return call;
}
