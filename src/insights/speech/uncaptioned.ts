import type { Call, Range, Turn } from "../../records/call";
import { addRange, missingRanges } from "../../records/intervals";
import { partnerMask } from "./overlaps";

export function blankMask(call: Call, turn?: Turn) {
  if (turn?.speaker !== "you" || turn.text) return;
  const mask = partnerMask(call, turn);
  if (mask.some(([a, b]) => a < turn.endMs && b > turn.startMs)) return mask;
}

export function possibleOverlap(call: Call, turn?: Turn) {
  return !!blankMask(call, turn);
}

function activity(call: Call, speaker: Turn["speaker"]) {
  const active: Range[] = [];
  if (speaker === "partner") {
    for (const [a, b] of call.partnerSpeech ?? []) addRange(active, a, b, 160);
  } else {
    const mutes: Range[] = [];
    for (const m of call.measures) {
      if (m.kind === "speech") addRange(active, m.startMs, m.endMs, 100);
      if (m.kind === "mute") addRange(mutes, m.startMs, m.endMs, 0);
    }
    return active.flatMap(([a, b]) => missingRanges(a, b, mutes));
  }
  return active;
}

function missing(call: Call, speaker: Turn["speaker"]) {
  const user = speaker === "you";
  const known: Range[] = [];
  const spoken = call.turns.filter((t) => t.speaker === speaker);
  // Live timestamps are approximate. Allow for playout delay on the remote track.
  const cushion = user ? 550 : 750;
  for (const turn of spoken) {
    const parts = turn.original === undefined && turn.fragments?.length ? turn.fragments : [turn];
    for (const t of parts) addRange(known, Math.max(0, t.startMs - cushion), t.endMs + cushion, 0);
  }
  const holes: Range[] = [];
  for (const [a, b] of activity(call, speaker)) {
    for (const [x, y] of missingRanges(a, Math.min(b, call.durationMs), known)) {
      const threshold = !user
        ? 800
        : !spoken.length || (a === x && Math.min(b, call.durationMs) === y)
          ? 240
          : 1600;
      if (y - x >= threshold) addRange(holes, x, y, Math.min(500, cushion - 1));
    }
  }
  if (
    user &&
    !spoken.length &&
    !holes.length &&
    call.speechMs >= 240 &&
    !call.measures.some((m) => m.kind === "speech")
  ) {
    for (const m of call.measures) if (m.kind === "mute") addRange(known, m.startMs, m.endMs, 0);
    for (const [a, b] of call.ranges.you) {
      for (const [x, y] of missingRanges(a, b, known)) addRange(holes, x, y);
    }
  }
  return holes.map(([startMs, endMs]) => ({
    id: (user ? "missing-" : "unheard-") + startMs,
    startMs,
    endMs,
    speaker,
    text: "",
  }));
}

export function addUntranscribed(call: Call) {
  return [...call.turns, ...missing(call, "you"), ...missing(call, "partner")].sort(
    (a, b) => a.startMs - b.startMs,
  );
}
