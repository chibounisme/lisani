import type { Call, Measured, Range, Turn } from "../../records/call";
import { addRange, covers } from "../../records/intervals";
import { replyRate } from "./pace";
import { microphone } from "./signal";

function validPauses(m: Measured) {
  const { gaps, speechMs, spanMs } = m.delivery;
  let prior = 0;
  let silence = 0;
  for (const { startMs, endMs } of gaps) {
    if (startMs <= prior || endMs >= m.endMs - m.startMs || endMs - startMs < 400) return false;
    prior = endMs;
    silence += endMs - startMs;
  }
  return speechMs + silence <= spanMs;
}

export function samples(call: Call, ranges?: Range[]) {
  if (!call.measured.length) return [];
  const coverage = ranges ?? microphone(call);
  const turns = new Map(call.turns.map((t) => [t.id, t]));
  const sorted = [...call.measured].sort((a, b) => a.startMs - b.startMs || b.endMs - a.endMs);
  let through = 0;
  return sorted.filter((m) => {
    const turn = turns.get(m.turnId);
    const d = m.delivery;
    if (
      turn?.speaker !== "you" ||
      m.startMs < turn.startMs ||
      m.endMs > turn.endMs ||
      m.startMs < through ||
      (d.signal === "usable" && (d.speechMs < 240 || !validPauses(m))) ||
      d.spanMs > m.endMs - m.startMs ||
      !covers(coverage, m)
    )
      return false;
    through = m.endMs;
    return true;
  });
}

// Keep unusable recordings as exclusions even when they cannot contribute to speech totals.
export function withValidatedSamples(call: Call) {
  return { ...call, measured: samples(call, call.ranges.you) };
}

export function readings(call: Call) {
  return samples(call).filter((m) => m.delivery.signal === "usable");
}

export function replyMeasurements(call: Call, turn: Turn, usable = readings(call)) {
  const measures = usable.filter((m) => m.turnId === turn.id);
  const ranges: Range[] = [];
  let duration = 0;
  for (const m of measures) {
    addRange(ranges, m.startMs, m.endMs, 0);
    duration += m.delivery.speechMs;
  }
  const complete = covers(ranges, turn);
  const pace = complete ? replyRate(call, turn, measures)?.rate : undefined;
  return { duration, complete, pace, ranges, measures };
}

function paceSummary(call: Call, usable: Measured[]) {
  const byTurn = new Map<string, Measured[]>();
  for (const m of usable) {
    const list = byTurn.get(m.turnId) ?? [];
    list.push(m);
    byTurn.set(m.turnId, list);
  }
  const samples = call.turns.flatMap(
    (turn) => replyRate(call, turn, byTurn.get(turn.id) ?? []) ?? [],
  );
  const first = samples[0];
  if (!first) return;
  const words = samples.reduce((n, m) => n + m.words, 0);
  const spanMs = samples.reduce((n, m) => n + m.spanMs, 0);
  const average = words / spanMs;
  // Use a real reply close to the whole-call estimate as the example in Stats.
  const distance = (m: typeof first) => Math.abs(m.words / m.spanMs - average);
  const best = samples.reduce((a, b) => (distance(a) <= distance(b) ? a : b));
  return { words, spanMs, atMs: best.atMs };
}

export function deliverySummary(call: Call) {
  const usable = readings(call);
  if (!usable[0]) return;
  const example = usable.find((m) => m.delivery.gaps.length);
  const pause = example?.delivery.gaps[0];
  return {
    atMs: example && pause ? example.startMs + pause.startMs : usable[0].startMs,
    speechMs: usable.reduce((n, m) => n + m.delivery.speechMs, 0),
    spanMs: usable.reduce((n, m) => n + m.delivery.spanMs, 0),
    pauses: usable.reduce((n, m) => n + m.delivery.gaps.length, 0),
    pace: paceSummary(call, usable),
  };
}
