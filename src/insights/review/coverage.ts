import {
  type Assessment,
  astra,
  type Call,
  knownReviewVersion,
  type Range,
  type Turn,
} from "../../records/call";
import { addRange, covers, intersects, missingRanges } from "../../records/intervals";

export function microphoneRanges(call: Call) {
  const excluded: Range[] = [];
  for (const m of call.measures)
    if (m.kind === "mute" || m.kind === "gap") addRange(excluded, m.startMs, m.endMs, 0);
  for (const g of call.gaps) if (g.track === "you") addRange(excluded, g.startMs, g.endMs, 0);
  for (const match of call.playbackMatches ?? []) addRange(excluded, ...match, 0);
  return call.ranges.you.flatMap(([a, b]) => missingRanges(a, b, excluded));
}

export type SourceGap =
  | { reason: "captionGap"; turn: Turn }
  | { reason: "recordingGap" | "missingPartner"; turn?: never };

export function sourceGap(call: Call, audio?: Range[]): SourceGap | undefined {
  const turn = call.turns.find((t) => !t.text.trim());
  if (turn) return { reason: "captionGap", turn };
  if (
    call.status !== "complete" ||
    call.gaps.some((g) => g.track !== "camera") ||
    call.measures.some((m) => m.kind === "gap") ||
    (audio &&
      call.turns.some(
        (t) => t.speaker === "you" && !audio.some(([a, b]) => a < t.endMs && b > t.startMs),
      ))
  )
    return { reason: "recordingGap" };
  if (call.turns.length && !call.turns.some((t) => t.speaker === "partner"))
    return { reason: "missingPartner" };
}

export function wholeCall(
  call: Call,
  review: Assessment | undefined,
): review is Assessment & { state: "complete" } {
  if (
    review?.state !== "complete" ||
    !knownReviewVersion(review.version) ||
    review.issue ||
    review.missing.length ||
    review.audioMissing?.length ||
    !covers(review.checked, { startMs: 0, endMs: call.durationMs }) ||
    !call.turns.some((t) => t.speaker === "you")
  )
    return false;
  const expected = review.model === astra ? microphoneRanges(call) : undefined;
  if (sourceGap(call, expected)) return false;
  const audio = review.audioRanges ?? [];
  return !expected || expected.every(([startMs, endMs]) => covers(audio, { startMs, endMs }));
}

function unchecked(prior: Assessment, duration: number) {
  const missing = missingRanges(0, duration, prior.checked);
  for (const gap of prior.missing) addRange(missing, ...gap, 0);
  return missing;
}

export function reviewedAudio(call: Call, ranges: Range[], omitted: Range[] = []) {
  const excluded = missingRanges(0, call.durationMs, microphoneRanges(call));
  for (const gap of omitted) addRange(excluded, ...gap, 0);
  return ranges.flatMap(([a, b]) => missingRanges(a, b, excluded));
}

export function reconcileCoverage(call: Call, review: Assessment): Assessment {
  // Edits reset transcript coverage but keep independent observations from the earlier audio.
  if (review.state === "stale") return review;
  const missing = unchecked(review, call.durationMs);
  const checked = missingRanges(0, call.durationMs, missing);
  if (review.model !== astra)
    return {
      ...review,
      checked,
      missing,
      audioRanges: [],
      audioMissing: [],
      videoFrames: [],
      video: false,
    };
  const audioRanges = reviewedAudio(call, review.audioRanges ?? [], [
    ...missing,
    ...(review.audioMissing ?? []),
  ]);
  return {
    ...review,
    checked,
    missing,
    video: review.video ?? (call.video && call.reviewVideo && review.videoFrames.length > 0),
    audioRanges,
    audioMissing: missingAudio(call, checked, audioRanges),
  };
}

// Recover an incomplete upload by re-opening only the unchecked audio, keeping verified findings.
export function resume(prior: Assessment, duration: number) {
  const missing = unchecked(prior, duration);
  for (const gap of prior.audioMissing ?? []) addRange(missing, ...gap, 0);
  const checked = missingRanges(0, duration, missing);
  return {
    ...prior,
    checked,
    missing,
    audioRanges: prior.audioRanges?.flatMap(([a, b]) => missingRanges(a, b, missing)),
    audioMissing: [],
    state: "pending" as const,
    issue: undefined,
  };
}

export function windows(call: Call, review: Assessment): Range[] {
  if (review.model !== astra) return review.missing;
  const audible = microphoneRanges(call);
  const list: Range[] = [];
  for (const [a, b] of review.missing) {
    for (let start = a; start < b; start += 600_000) {
      const end = Math.min(start + 600_000, b);
      if (audible.some(([x, y]) => x < end && y > start)) list.push([start, end]);
    }
  }
  return list;
}

// Every request carries the entire dialogue. A fully muted or partner-only window has
// no microphone audio to send. Keep unknown intervals and any uncaptured user turns open.
export function including(call: Call, review: Assessment, range: Range) {
  const checked = review.checked.slice();
  addRange(checked, ...range, 0);
  if (review.model !== astra) return checked;
  const audible = microphoneRanges(call);
  const context = call.ranges.partner.slice();
  for (const m of call.measures) if (m.kind === "mute") addRange(context, m.startMs, m.endMs, 0);
  for (const match of call.playbackMatches ?? []) addRange(context, ...match, 0);
  for (const [a, b] of review.missing) {
    for (let startMs = a; startMs < b; startMs += 600_000) {
      const endMs = Math.min(startMs + 600_000, b);
      const span = { startMs, endMs };
      if (
        !audible.some(([x, y]) => x < endMs && y > startMs) &&
        covers(context, span) &&
        !call.turns.some((t) => t.speaker === "you" && intersects(t, span)) &&
        !call.gaps.some((g) => g.track !== "camera" && intersects(g, span))
      )
        addRange(checked, startMs, endMs, 0);
    }
  }
  return checked;
}

export function missingAudio(call: Call, checked: Range[], audio: Range[]) {
  const unchecked = missingRanges(0, call.durationMs, checked);
  const accounted = audio.slice();
  for (const gap of unchecked) addRange(accounted, ...gap, 0);
  return microphoneRanges(call).flatMap(([a, b]) => missingRanges(a, b, accounted));
}
