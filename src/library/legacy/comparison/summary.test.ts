import { expect, it } from "vitest";
import type { HistoryItem } from "../history";
import { previousAnswer } from "./previous";
import { rates, type Summary } from "./summary";

const current: Summary = {
  language: "English",
  exercise: "conversation-interview",
  durationMs: 10000,
  speechMs: 7500,
  gaps: 1,
  followUp: false,
  wpm: 65,
};
it("normalizes by total recording time, preserving zero and withholding short rates", () => {
  expect(rates({ ...current, durationMs: 20000, speechMs: 15000, gaps: 2 })).toEqual(
    rates(current),
  );
  expect(rates({ ...current, gaps: 0 })?.gapsPerMinute).toBe(0);
  expect(rates({ ...current, durationMs: 4999, speechMs: 4000 })?.gapsPerMinute).toBeNull();
  expect(rates({ ...current, durationMs: 5000, speechMs: 4000 })?.gapsPerMinute).toBe(12);
});

function entry(id: number, summary: Summary | null): HistoryItem {
  return { id, createdMs: 100 * id, summary, hasText: false, hasAudio: false };
}

it("selects the previous saved match by save order and never compares a row with itself", () => {
  const entries = [
    entry(9, current),
    entry(8, current),
    entry(7, null),
    entry(6, { ...current, exercise: "conversation-drill-call" }),
    entry(5, { ...current, followUp: true }),
    entry(4, { ...current, language: "French" }),
    entry(3, { ...current, language: undefined }),
    entry(2, { ...current, wpm: null, gaps: 0 }),
    entry(1, current),
  ];
  expect(previousAnswer(current, entries)?.createdMs).toBe(900);
  expect(previousAnswer(current, entries, 8)?.createdMs).toBe(200);
  expect(previousAnswer(current, entries, 2)?.createdMs).toBe(100);
  expect(previousAnswer(current, entries, 1)).toBeUndefined();
});

it("withholds comparisons for damaged, missing or unrelated measurements", () => {
  for (const patch of [
    { durationMs: null },
    { durationMs: 0 },
    { durationMs: Number.NaN },
    { speechMs: null },
    { speechMs: 10500 },
    { gaps: null },
    { gaps: -1 },
    { gaps: 7 },
    { signal: "quiet" },
    { language: undefined },
    { exercise: "retry-interview" },
    { exercise: "conversation-call" },
    { exercise: "conversation-personal" },
  ] as const) {
    const invalid = { ...current, ...patch };
    expect(previousAnswer(invalid, [entry(1, invalid)])).toBeUndefined();
    expect(previousAnswer(current, [entry(1, invalid)])).toBeUndefined();
  }
});
