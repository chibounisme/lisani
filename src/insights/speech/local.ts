import { invoke } from "@tauri-apps/api/core";
import type { Delivery, Span } from "../../desktop";
import type { Call, Measured, Moment } from "../../records/call";
import { intersects } from "../../records/intervals";
import { paceMoments } from "./faster";
import { overlaps } from "./overlaps";
import { possibleOverlap } from "./uncaptioned";
import { wordMatches } from "./words";

export function makeMoment(kind: Moment["kind"], span: Span, turnId?: string): Moment {
  const { startMs, endMs } = span;
  return { id: [kind, startMs, endMs].join("-"), kind, startMs, endMs, turnId };
}
export function localMoments(call: Call) {
  const moments: Moment[] = [];
  const overlap = overlaps(call);
  for (const t of call.turns) {
    if (t.speaker !== "you") continue;
    for (const shift of paceMoments(call, t))
      if (!overlap.some((o) => intersects(o, shift))) moments.push(makeMoment("pace", shift, t.id));
    for (const match of wordMatches(t)) {
      moments.push({ ...makeMoment(match.kind, match, t.id), text: match.text });
    }
  }
  for (const o of overlap) {
    if (o.endMs - o.startMs < 150) continue;
    const turn = call.turns.find((t) => t.speaker === "you" && intersects(t, o));
    moments.push(makeMoment("overlap", o, turn?.id));
  }
  for (const m of call.measures) {
    if (m.kind === "clipping" || m.kind === "quiet") moments.push(makeMoment(m.kind, m));
  }
  for (const { delivery, startMs, turnId } of call.measured) {
    if (delivery.signal !== "usable") continue;
    for (const g of delivery.gaps) {
      const pause = { startMs: startMs + g.startMs, endMs: startMs + g.endMs };
      if (call.gaps.some((x) => x.track === "you" && intersects(pause, x))) continue;
      if (
        call.measures.some(
          (m) => ["mute", "clipping", "gap"].includes(m.kind) && intersects(pause, m),
        )
      )
        continue;
      moments.push(makeMoment("pause", pause, turnId));
    }
  }
  const kept = call.moments.filter((m) => m.kind === "manual");
  return {
    moments: [...kept, ...moments].sort((a, b) => a.startMs - b.startMs),
    measures: [...call.measures.filter((m) => m.kind !== "overlap"), ...overlap],
  };
}

export { addUntranscribed } from "./uncaptioned";

export async function measure(call: Call, stopped: () => boolean) {
  const measured: Measured[] = [];
  for (const turn of call.turns) {
    if (turn.speaker !== "you" || possibleOverlap(call, turn)) continue;
    for (const [a, b] of call.ranges.you) {
      const through = Math.min(turn.endMs, b);
      for (let startMs = Math.max(turn.startMs, a); startMs < through; startMs += 120_000) {
        if (stopped()) return measured;
        const endMs = Math.min(through, startMs + 120_000);
        if (endMs - startMs < 200) continue;
        try {
          const delivery = await invoke<Delivery>("measure_span", { id: call.id, startMs, endMs });
          if (delivery) measured.push({ turnId: turn.id, startMs, endMs, delivery });
        } catch {
          // Replay stays available when one interval has no usable measurement.
        }
      }
    }
  }
  return measured;
}
