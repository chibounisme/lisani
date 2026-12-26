import type { Call, Measurement, Range } from "../../records/call";
import { addRange } from "../../records/intervals";

export function overlaps(call: Call): Measurement[] {
  const user: Range[] = [];
  const partner: Range[] = [];
  for (const t of call.turns) {
    if (t.speaker === "you") addRange(user, t.startMs, t.endMs, 0);
    else if (!call.partnerSpeech?.length) addRange(partner, t.startMs, t.endMs, 0);
  }
  // Captions are approximate. Prefer when the partner's audio actually played,
  // including speech that never got a caption.
  for (const [a, b] of call.partnerSpeech ?? []) addRange(partner, a, b, 0);
  for (const m of call.measures) if (m.kind === "speech") addRange(user, m.startMs, m.endMs, 0);
  const masks: Measurement[] = [];
  let i = 0;
  for (const [start, end] of user) {
    while ((partner[i]?.[1] ?? Infinity) <= start) i++;
    for (let j = i; j < partner.length; j++) {
      const p = partner[j];
      if (!p || p[0] >= end) break;
      const startMs = Math.max(start, p[0]);
      const endMs = Math.min(end, p[1], call.durationMs);
      if (startMs < endMs) masks.push({ kind: "overlap", startMs, endMs });
    }
  }
  return masks;
}
