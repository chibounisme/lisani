import { type Assessment, astra, type Call, type Range } from "../../records/call";
import { addRange, covers, intersects, missingRanges } from "../../records/intervals";

export function microphoneRanges(call: Call) {
  const excluded: Range[] = [];
  for (const m of call.measures)
    if (m.kind === "mute" || m.kind === "gap") addRange(excluded, m.startMs, m.endMs, 0);
  for (const g of call.gaps) if (g.track === "you") addRange(excluded, g.startMs, g.endMs, 0);
  return call.ranges.you.flatMap(([a, b]) => missingRanges(a, b, excluded));
}

// Recover an incomplete upload by re-opening only the unchecked audio, keeping verified findings.
export function resume(prior: Assessment, duration: number) {
  const missing = missingRanges(0, duration, prior.checked);
  for (const gap of prior.missing) addRange(missing, ...gap, 0);
  for (const gap of prior.audioMissing ?? []) addRange(missing, ...gap, 0);
  const checked = missingRanges(0, duration, missing);
  return {
    ...prior,
    checked,
    missing,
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
