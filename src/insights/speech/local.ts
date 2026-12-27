import { invoke } from "@tauri-apps/api/core";
import type { Delivery, Span } from "../../desktop";
import { preserve } from "../../records/bookmarks";
import type { Call, Moment, Range } from "../../records/call";
import { covers, intersects, missingRanges } from "../../records/intervals";
import { paceMoments } from "./faster";
import { samples, withValidatedSamples } from "./measurements";
import { overlapMoments, overlaps } from "./overlaps";
import { audible, microphone } from "./signal";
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

// Caption timestamps can straddle the first or last 20 ms of a partner audio frame.
// Keep only the clean part of the cue. Never bridge missing sound or an interior overlap.
function wordWindow(call: Call, span: Span, clear: Range[]) {
  if (covers(clear, span)) return span;
  if (interrupted(call, span) || !covers(call.ranges.you, span)) return;
  const edge = Math.min(19, Math.floor((span.endMs - span.startMs) / 10));
  for (const [a, b] of clear) {
    const startMs = Math.max(a, span.startMs);
    const endMs = Math.min(b, span.endMs);
    if (startMs - span.startMs + span.endMs - endMs > edge) continue;
    const outside = missingRanges(span.startMs, span.endMs, [[startMs, endMs]]);
    if (outside.every(([startMs, endMs]) => covers(call.partnerSpeech ?? [], { startMs, endMs })))
      return { startMs, endMs };
  }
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

export function localMoments(record: Call) {
  const call = withValidatedSamples(record);
  const overlap = overlaps(call);
  const measures = call.measures.filter((m) => {
    if (m.kind !== "pause") return m.kind !== "overlap";
    return !call.measured.some(
      (s) => s.delivery.signal === "usable" && s.startMs <= m.startMs && s.endMs >= m.endMs,
    );
  });
  measures.push(...overlap);
  const saved = call.moments.filter((m) => savedSignal(call, m));
  for (const { kind, startMs, endMs } of saved)
    if (kind === "clipping") measures.push({ kind, startMs, endMs });
  const source = { ...call, measures };
  const clear = microphone(source);
  const recorded = microphone(source, true);
  const kept: Moment[] = [];
  function pause(marker: Moment) {
    if (covers(clear, marker)) kept.push(marker);
    // Silence during playout rules out a mic overlap, even if the sample later fails to decode.
    else if (overlap.some((o) => intersects(o, marker)))
      measures.push({ kind: "pause", startMs: marker.startMs, endMs: marker.endMs });
  }
  for (const m of saved) if (m.kind === "pause") pause(m);
  for (const { delivery, startMs, turnId } of call.measured) {
    if (delivery.signal !== "usable") continue;
    for (const g of delivery.gaps) {
      const span = { startMs: startMs + g.startMs, endMs: startMs + g.endMs };
      pause(makeMoment("pause", span, turnId));
    }
  }
  const moments = overlapMoments(source, kept);
  for (const t of call.turns) {
    if (t.speaker !== "you") continue;
    for (const shift of paceMoments(source, t)) moments.push(makeMoment("pace", shift, t.id));
    for (const match of wordMatches(t)) {
      const span = wordWindow(source, match, clear);
      if (!span || !audible(source, span, clear)) continue;
      moments.push({ ...makeMoment(match.kind, span, t.id), text: match.text });
    }
  }
  for (const m of measures) {
    if (m.kind === "clipping" && covers(recorded, m)) moments.push(makeMoment(m.kind, m));
    if (m.kind === "quiet" && audible(source, m, clear)) moments.push(makeMoment(m.kind, m));
  }
  return { moments: preserve(call, [...kept, ...moments], call.moments), measures };
}

export { addUntranscribed } from "./uncaptioned";

// Native analysis trims leading and trailing silence. Split inside detected speech
// when possible so a pause at the two-minute limit stays in one measurement.
function boundary(call: Call, from: number, through: number) {
  const limit = from + 120_000;
  if (through <= limit) return through;
  const latest = Math.min(limit, through - 3000);
  let split = 0;
  for (const m of call.measures) {
    if (m.kind !== "speech") continue;
    const end = Math.min(latest, m.endMs - 240);
    if (end >= m.startMs + 240 && end >= from + 60_000) split = Math.max(end, split);
  }
  return from + Math.floor(((split || latest) - from) / 20) * 20;
}

export async function measure(call: Call, stopped: () => boolean) {
  const clear = microphone(call);
  const measured = samples(call, clear);
  const saved = measured.map<Range>((m) => [m.startMs, m.endMs]);
  const ranges = clear.flatMap(([start, end]) => missingRanges(start, end, saved));
  if (!ranges.length) return measured;
  const replies = call.turns
    .filter((t) => t.speaker === "you")
    .sort((a, b) => a.startMs - b.startMs);
  let throughReply = 0;
  for (const turn of replies) {
    // A missing caption can be nested between two fragments of the same reply.
    const from = Math.max(turn.startMs, throughReply);
    throughReply = Math.max(throughReply, turn.endMs);
    for (const [a, b] of ranges) {
      const through = Math.min(turn.endMs, b);
      let cursor = Math.max(from, a);
      while (cursor < through) {
        if (stopped()) return measured;
        const startMs = cursor;
        const endMs = boundary(call, startMs, through);
        cursor = endMs;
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
  return measured.sort((a, b) => a.startMs - b.startMs);
}
