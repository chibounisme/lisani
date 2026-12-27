import { invoke } from "@tauri-apps/api/core";
import type { Delivery, Span } from "../../desktop";
import type { Call, Measured, Moment } from "../../records/call";
import { covers, intersects } from "../../records/intervals";
import { paceMoments } from "./faster";
import { overlapMoments, overlaps } from "./overlaps";
import { possibleOverlap } from "./uncaptioned";
import { wordMatches } from "./words";

export function makeMoment(kind: Moment["kind"], span: Span, turnId?: string): Moment {
  const { startMs, endMs } = span;
  return { id: [kind, startMs, endMs].join("-"), kind, startMs, endMs, turnId };
}

function interrupted(call: Call, span: Span) {
  return (
    call.gaps.some((g) => g.track === "you" && intersects(span, g)) ||
    call.measures.some((m) => ["mute", "clipping", "gap"].includes(m.kind) && intersects(span, m))
  );
}

// A damaged call can still have a marker for a measurement the decoder discarded.
function savedSignal(call: Call, marker: Moment) {
  if (call.status !== "partial" || (marker.kind !== "pause" && marker.kind !== "clipping"))
    return false;
  if (marker.turnId) {
    const turn = call.turns.find((t) => t.id === marker.turnId);
    if (turn?.speaker !== "you" || marker.startMs < turn.startMs || marker.endMs > turn.endMs)
      return false;
  }
  return (
    marker.endMs <= call.durationMs &&
    covers(call.ranges.you, marker) &&
    !interrupted(call, marker) &&
    !call.measured.some((m) => intersects(m, marker)) &&
    !call.playbackMatches?.some(([startMs, endMs]) => intersects(marker, { startMs, endMs }))
  );
}

export function localMoments(call: Call) {
  const kept = call.moments.filter((m) => m.kind === "manual" || savedSignal(call, m));
  const moments = overlapMoments(call, kept);
  const overlap = overlaps(call);
  for (const t of call.turns) {
    if (t.speaker !== "you") continue;
    for (const shift of paceMoments(call, t))
      if (!overlap.some((o) => intersects(o, shift))) moments.push(makeMoment("pace", shift, t.id));
    for (const match of wordMatches(t)) {
      moments.push({ ...makeMoment(match.kind, match, t.id), text: match.text });
    }
  }
  for (const m of call.measures) {
    if (m.kind === "clipping" || m.kind === "quiet") moments.push(makeMoment(m.kind, m));
  }
  for (const { delivery, startMs, turnId } of call.measured) {
    if (delivery.signal !== "usable") continue;
    for (const g of delivery.gaps) {
      const pause = { startMs: startMs + g.startMs, endMs: startMs + g.endMs };
      if (interrupted(call, pause)) continue;
      moments.push(makeMoment("pause", pause, turnId));
    }
  }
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
