import type { Call, Measured } from "../../records/call";
import { covers, intersects } from "../../records/intervals";
import { replyRate } from "./pace";

export function quality(call: Call, m: Measured) {
  const d = m.delivery;
  if (
    d.signal !== "usable" ||
    d.speechMs <= 0 ||
    d.speechMs > d.spanMs ||
    d.spanMs > m.endMs - m.startMs ||
    !covers(call.ranges.you, m) ||
    call.gaps.some((g) => g.track !== "camera" && intersects(g, m)) ||
    call.measures.some((s) => ["mute", "gap", "clipping"].includes(s.kind) && intersects(s, m))
  )
    return "signal";
  if (call.measures.some((s) => s.kind === "overlap" && intersects(m, s))) return "overlap";
  return "usable";
}

function paceSummary(call: Call, usable: Measured[]) {
  const turns = new Map(call.turns.map((t) => [t.id, t]));
  const counts = new Map<string, number>();
  for (const { turnId } of call.measured) counts.set(turnId, (counts.get(turnId) ?? 0) + 1);
  const samples = usable.flatMap((m) => {
    const turn = turns.get(m.turnId);
    if (!turn || counts.get(m.turnId) !== 1) return [];
    return replyRate(call.language, turn, m) ?? [];
  });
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
  const usable = call.measured.filter((m) => quality(call, m) === "usable");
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
