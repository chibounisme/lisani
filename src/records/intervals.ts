import type { Span } from "../desktop";
import type { Range } from "./call";

export function addRange(list: Range[], start: number, end: number, tolerance = 1) {
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    end <= start ||
    start < 0 ||
    !Number.isSafeInteger(tolerance) ||
    tolerance < 0
  )
    return;
  let i = list.length;
  while (i > 0 && (list[i - 1]?.[1] ?? -1) + tolerance >= start) i--;
  let through = i;
  while (through < list.length) {
    const next = list[through];
    if (!next || next[0] > end + tolerance) break;
    start = Math.min(next[0], start);
    end = Math.max(next[1], end);
    through++;
  }
  list.splice(i, through - i, [start, end]);
}

export const total = (ranges: Range[]) => ranges.reduce((n, [a, b]) => n + b - a, 0);
export const intersects = (a: Span, b: Span) =>
  a.startMs < a.endMs && b.startMs < b.endMs && a.startMs < b.endMs && a.endMs > b.startMs;
export function covers(ranges: Range[], { startMs, endMs }: Span) {
  if (startMs < 0 || endMs <= startMs) return false;
  let cursor = startMs;
  for (const [a, b] of ranges) {
    if (a > cursor) return false;
    cursor = Math.max(b, cursor);
    if (cursor >= endMs) return true;
  }
  return false;
}
export function missingRanges(start: number, end: number, ranges: Range[]): Range[] {
  const missing: Range[] = [];
  let cursor = start;
  for (const [a, b] of ranges) {
    if (cursor >= end) break;
    if (a > cursor) missing.push([cursor, Math.min(a, end)]);
    cursor = Math.max(b, cursor);
    if (cursor >= end) break;
  }
  if (cursor < end) missing.push([cursor, end]);
  return missing;
}
