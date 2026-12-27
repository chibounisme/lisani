import type { Span } from "../../desktop";
import type { Call, Measurement, Moment, Range, Turn } from "../../records/call";
import { addRange, covers, intersects, missingRanges } from "../../records/intervals";

export function overlaps(call: Call): Measurement[] {
  const ranges = sharedActivity(call, "mask");
  const recorded = call.partnerSpeech?.length ? call.ranges.partner : [];
  for (const m of call.measures) {
    if (m.kind !== "overlap") continue;
    for (const [a, b] of missingRanges(m.startMs, m.endMs, recorded)) addRange(ranges, a, b, 0);
  }
  return ranges.map(([startMs, endMs]) => ({
    kind: "overlap",
    startMs,
    endMs,
  }));
}

export function partnerMask(call: Call, span?: Span) {
  const start = span?.startMs ?? 0;
  const end = span?.endMs ?? call.durationMs;
  const mask: Range[] = [];
  // Bridge brief silences only when excluding uncertain audio from analysis.
  const tolerance = 120;
  for (const [a, b] of call.partnerSpeech ?? []) {
    if (a < end + tolerance && b > start - tolerance) addRange(mask, a, b, tolerance);
  }

  // A partial recording can have playout for one reply and only captions for another.
  const gaps = missingRanges(start, end, call.partnerSpeech?.length ? call.ranges.partner : []);
  for (const gap of call.gaps) {
    if (gap.track === "partner")
      addRange(gaps, Math.max(start, gap.startMs), Math.min(end, gap.endMs), 0);
  }
  if (gaps.length) {
    for (const t of call.turns) {
      if (t.speaker !== "partner" || t.endMs <= start || t.startMs >= end) continue;
      for (const [a, b] of gaps) addRange(mask, Math.max(a, t.startMs), Math.min(b, t.endMs), 0);
    }
  }
  return mask;
}

function sharedActivity(call: Call, purpose: "mask" | "moment") {
  const user: Range[] = [];
  const partner = purpose === "mask" ? partnerMask(call) : [];
  if (purpose === "mask") {
    for (const t of call.turns) if (t.speaker === "you") addRange(user, t.startMs, t.endMs, 0);
  } else {
    for (const [a, b] of call.partnerSpeech ?? []) addRange(partner, a, b, 0);
  }
  for (const m of call.measures) if (m.kind === "speech") addRange(user, m.startMs, m.endMs, 0);
  return simultaneous(user, partner, call.durationMs);
}

function simultaneous(user: Range[], partner: Range[], durationMs: number, first = 0) {
  const masks: Range[] = [];
  let i = first;
  for (const [start, end] of user) {
    while ((partner[i]?.[1] ?? Infinity) <= start) i++;
    for (let j = i; j < partner.length; j++) {
      const p = partner[j];
      if (!p || p[0] >= end) break;
      const startMs = Math.max(start, p[0]);
      const endMs = Math.min(end, p[1], durationMs);
      if (startMs < endMs) masks.push([startMs, endMs]);
    }
  }
  return masks;
}

function spokenWords(turn: Turn): Range[] {
  const words: Range[] = [];
  if (turn.original !== undefined) return words;
  const parts = turn.fragments ?? [turn];
  const text = parts.map((p) => p.text).join("");
  if (text.trim() !== turn.text) return words;
  for (const part of parts) {
    if (part.startMs < turn.startMs || part.endMs > turn.endMs) return [];
    if (/[\p{L}\p{N}]/u.test(part.text)) addRange(words, part.startMs, part.endMs, 0);
  }
  return words;
}

function uncertain(call: Call, saved: Moment[]): Span[] {
  const blocked: Span[] = call.measures.filter((m) =>
    ["gap", "mute", "clipping", "pause"].includes(m.kind),
  );
  for (const m of saved) if (m.kind === "pause" || m.kind === "clipping") blocked.push(m);
  for (const gap of call.gaps) if (gap.track !== "camera") blocked.push(gap);
  for (const [startMs, endMs] of call.playbackMatches ?? []) blocked.push({ startMs, endMs });
  for (const sample of call.measured) {
    const { delivery, startMs } = sample;
    if (delivery.signal !== "usable") blocked.push(sample);
    for (const gap of delivery.gaps)
      blocked.push({ startMs: startMs + gap.startMs, endMs: startMs + gap.endMs });
  }
  return blocked;
}

// The live voice detector looks back 200 ms. A meter tail alone can cross
// a turn boundary, so require longer continuous evidence on both tracks.
const minimumMs = 240;

export function overlapMoments(call: Call, saved = call.moments): Moment[] {
  const moments = call.moments.filter((m) => {
    const decision = call.decisions[m.id];
    return m.kind === "overlap" && (decision?.state || decision?.difficulty);
  });
  if (!call.partnerSpeech?.length) return moments;

  // A mask can include estimates from either caption. An observation needs
  // actual mic activity during playout, independently backed by timed words.
  const active = sharedActivity(call, "moment").filter(([a, b]) => b - a >= minimumMs);
  if (!active.length) return moments;

  const blocked = uncertain(call, saved);
  const replies = call.turns
    .filter((t) => t.speaker === "you" && t.text.trim())
    .sort((a, b) => a.startMs - b.startMs);
  let first = 0;
  for (const turn of replies) {
    if (moments.some((m) => m.turnId === turn.id)) continue;
    while ((active[first]?.[1] ?? Infinity) <= turn.startMs) first++;
    const words = simultaneous(spokenWords(turn), active, turn.endMs, first);
    let best: Moment | undefined;
    for (const [startMs, endMs] of words) {
      const duration = endMs - startMs;
      if (duration < minimumMs || (best && duration <= best.endMs - best.startMs)) continue;
      const span = { startMs, endMs };
      if (
        !covers(call.ranges.you, span) ||
        !covers(call.ranges.partner, span) ||
        blocked.some((m) => intersects(m, span)) ||
        moments.some((m) => intersects(m, span))
      )
        continue;
      best = { ...span, id: `overlap-${startMs}-${endMs}`, kind: "overlap", turnId: turn.id };
    }
    if (best) moments.push(best);
  }
  return moments.sort((a, b) => a.startMs - b.startMs);
}
