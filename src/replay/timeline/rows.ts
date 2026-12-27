import { possibleOverlap } from "../../insights/speech/uncaptioned";
import type { Call, Range, Turn } from "../../records/call";
import { addRange, missingRanges, total } from "../../records/intervals";
import type { Note } from "./notes";

export type AudioGroup = { id: string; clips: [Turn, ...Turn[]] };

// A brief intersection at either end must not bury a longer independent mic segment.
export function blankSource(call: Call, turn?: Turn) {
  if (!turn || !possibleOverlap(call, turn)) return;
  if (!call.partnerSpeech?.length) return "uncaptioned";
  const independent: Range[] = [];
  for (const [a, b] of missingRanges(turn.startMs, turn.endMs, call.partnerSpeech)) {
    for (const m of call.measures) {
      if (m.kind !== "speech" || m.endMs <= a || m.startMs >= b) continue;
      addRange(independent, Math.max(a, m.startMs), Math.min(b, m.endMs), 0);
    }
  }
  return total(independent) * 2 > turn.endMs - turn.startMs &&
    independent.some(([a, b]) => b - a >= 240)
    ? "microphone"
    : "uncaptioned";
}

export function timelineRows(call: Call, map: Map<string, Note[]>) {
  const visible = (note: Note) => call.decisions[note.id]?.state !== "dismiss";
  const markers = (map.get("") ?? []).filter(visible);
  const rows: (Turn | Note | AudioGroup)[] = [];
  for (const item of [...call.turns, ...markers].sort((a, b) => a.startMs - b.startMs)) {
    if (
      "speaker" in item &&
      item.id === `missing-${item.startMs}` &&
      item.original === undefined &&
      blankSource(call, item) === "uncaptioned" &&
      !map.get(item.id)?.some(visible)
    ) {
      const previous = rows.at(-1);
      if (previous && "clips" in previous) previous.clips.push(item);
      else rows.push({ id: item.id, clips: [item] });
    } else rows.push(item);
  }
  return rows.map((row) => ("clips" in row && row.clips.length === 1 ? row.clips[0] : row));
}
