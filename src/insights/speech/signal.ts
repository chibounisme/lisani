import type { Span } from "../../desktop";
import type { Call, Range } from "../../records/call";
import { addRange, covers, intersects, missingRanges } from "../../records/intervals";
import { partnerMask } from "./overlaps";

export function microphone(call: Call, allowClipping = false) {
  const blocked = partnerMask(call);
  for (const [a, b] of call.playbackMatches ?? []) addRange(blocked, a, b, 0);
  for (const g of call.gaps) {
    if (g.track !== "camera") addRange(blocked, g.startMs, g.endMs, 0);
  }
  for (const m of call.measures) {
    if (["mute", "gap", "overlap"].includes(m.kind) || (!allowClipping && m.kind === "clipping"))
      addRange(blocked, m.startMs, m.endMs, 0);
  }
  const ranges: Range[] = [];
  for (const [start, end] of call.ranges.you) {
    for (const [a, b] of missingRanges(start, Math.min(end, call.durationMs), blocked))
      addRange(ranges, a, b, 0);
  }
  return ranges;
}

export function audible(call: Call, span: Span, ranges = microphone(call)) {
  if (!covers(ranges, span)) return false;
  return !call.measured.some((m) => {
    if (!intersects(m, span)) return false;
    return (
      m.delivery.signal !== "usable" ||
      m.delivery.gaps.some(
        (g) => m.startMs + g.startMs <= span.startMs && m.startMs + g.endMs >= span.endMs,
      )
    );
  });
}
