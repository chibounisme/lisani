import type { Call, Finding, Range, ReviewResult } from "../../records/call";
import { addRange, covers, intersects, missingRanges, total } from "../../records/intervals";
import { microphone } from "../speech/signal";

export function signal(
  f: Finding,
  call: Call,
  frames: number[],
  result: Pick<ReviewResult, "audioRanges">,
) {
  if (!covers(result.audioRanges ?? [], f) || !covers(microphone(call), f)) return false;
  const pauses: Range[] = [];
  const speech: Range[] = [];
  for (const m of call.measures) {
    if (!intersects(m, f)) continue;
    if (m.kind === "cameraOff" && f.kind === "movement") return false;
    if (m.kind === "speech")
      addRange(speech, Math.max(m.startMs, f.startMs), Math.min(m.endMs, f.endMs), 0);
    if (m.kind === "pause") addRange(pauses, m.startMs, m.endMs, 0);
  }
  if (!speech.length) return false;
  for (const m of call.moments) {
    if (!intersects(m, f)) continue;
    if (m.kind === "clipping") return false;
    if (m.kind === "pause") addRange(pauses, m.startMs, m.endMs, 0);
  }
  for (const m of call.measured) {
    if (!intersects(m, f)) continue;
    if (m.delivery.signal !== "usable" || !m.delivery.speechMs) return false;
    for (const gap of m.delivery.gaps)
      addRange(pauses, m.startMs + gap.startMs, m.startMs + gap.endMs, 0);
  }
  // Exclude sub-frame tails. A restart can straddle a pause, but speech must cover a third of the marker.
  const active = speech
    .flatMap(([a, b]) => missingRanges(a, b, pauses))
    .filter(([a, b]) => b - a >= 20);
  if (3 * total(active) < f.endMs - f.startMs) return false;
  if (f.kind !== "movement") return true;
  if (
    !["jaw", "lip_contact", "lip_opening"].includes(f.movement ?? "") ||
    !call.reviewVideo ||
    !call.video ||
    !covers(call.ranges.camera, f)
  )
    return false;
  if (call.gaps.some((g) => g.track === "camera" && intersects(g, f))) return false;
  const times = frames.filter((t) => t >= f.startMs && t < f.endMs);
  return times.some((end, i) => {
    const start = times[i - 2];
    return (
      start !== undefined && end - start <= 500 && active.some(([a, b]) => a <= start && b > end)
    );
  });
}
