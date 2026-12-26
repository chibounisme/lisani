import { expect, it } from "vitest";
import type { Range } from "./call";
import { addRange, covers, intersects, missingRanges, total } from "./intervals";

it("out-of-order and duplicate packets join without concealing holes", () => {
  const spans: Range[] = [];
  for (const [a, b] of [
    [500, 750],
    [100, 180],
    [120, 175],
    [300, 400],
    [150, 300],
    [300, 400],
    [750, 900],
  ] as const) {
    addRange(spans, a, b, 0);
  }
  expect(spans).toEqual([
    [100, 400],
    [500, 900],
  ]);
  expect(missingRanges(0, 1000, spans)).toEqual([
    [0, 100],
    [400, 500],
    [900, 1000],
  ]);
  expect(missingRanges(150, 600, spans)).toEqual([[400, 500]]);
  expect(missingRanges(240, 380, spans)).toEqual([]);
  expect(total(spans)).toBe(700);
});

it("one missing millisecond counts when evaluating reviewed media", () => {
  const spans: Range[] = [];
  addRange(spans, 0, 40, 0);
  addRange(spans, 41, 80, 0);
  expect(covers(spans, { startMs: 0, endMs: 80 })).toBe(false);
  expect(missingRanges(0, 80, spans)).toEqual([[40, 41]]);
  addRange(spans, 40, 41, 0);
  expect(covers(spans, { startMs: 0, endMs: 80 })).toBe(true);
  expect(
    covers(
      [
        [0, 40],
        [40, 80],
      ],
      { startMs: 0, endMs: 80 },
    ),
  ).toBe(true);
});

it("invalid and empty intervals cannot count as evidence", () => {
  const spans: Range[] = [];
  for (const [a, b] of [
    [-2, 8],
    [0, 0],
    [10, 9],
    [NaN, 5],
    [1, 2.2],
    [0, Infinity],
  ] as const)
    addRange(spans, a, b);
  expect(spans).toEqual([]);
  for (const [startMs, endMs] of [
    [0, 0],
    [5, 1],
    [100, 100],
  ] as const) {
    expect(covers([[0, 100]], { startMs, endMs })).toBe(false);
    expect(intersects({ startMs: 0, endMs: 100 }, { startMs, endMs })).toBe(false);
  }
  expect(intersects({ startMs: 0, endMs: 100 }, { startMs: 100, endMs: 200 })).toBe(false);
});

it("coverage and its complement account for every instant exactly once", () => {
  const spans: Range[] = [];
  const present = new Set<number>();
  for (let i = 0; i < 160; i++) {
    const start = (i * 17) % 103;
    const end = Math.min(start + (i % 13) + 1, 103);
    addRange(spans, start, end, 0);
    for (let ms = start; ms < end; ms++) present.add(ms);
    const missing = missingRanges(0, 103, spans);
    expect(total(spans)).toBe(present.size);
    expect(total(spans) + total(missing)).toBe(103);
    expect(spans.every(([a, b]) => !missing.some(([x, y]) => x < b && y > a))).toBe(true);
  }
});
