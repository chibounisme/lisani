import type { Turn } from "./call";

export function fragments(turn: Turn) {
  const parts = turn.fragments;
  if (!parts || parts.length < 2 || turn.original !== undefined) return;
  const line = parts.map((p) => p.text).join("");
  if (
    line.trim() !== turn.text ||
    parts.some(
      (p) => !p.text || p.startMs < turn.startMs || p.endMs > turn.endMs || p.endMs <= p.startMs,
    )
  )
    return;
  let offset = line.trimStart().length - line.length;
  const spans = parts.map((p) => {
    const start = offset;
    offset += p.text.length;
    return { ...p, start, end: offset };
  });
  let index = 0;
  return (start: number, end: number) => {
    while ((spans[index]?.end ?? Infinity) <= start) index++;
    let startMs = turn.endMs;
    let endMs = turn.startMs;
    for (let i = index; i < spans.length; i++) {
      const span = spans[i];
      if (!span || span.start >= end) break;
      startMs = Math.min(startMs, span.startMs);
      endMs = Math.max(endMs, span.endMs);
    }
    if (startMs < turn.startMs || endMs > turn.endMs || startMs >= endMs) return;
    return { startMs, endMs };
  };
}
