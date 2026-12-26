import { expect, it } from "vitest";
import type { SpokenLanguage } from "../../../conversation/spokenLanguage";
import type { HistoryItem } from "../history";
import { type Benchmark, deliveryRates } from "./benchmark";
import { previousConversation } from "./previous";

const totals: Benchmark = {
  version: 1,
  model: "gpt-live-1.2",
  mode: "natural",
  difficulty: "gentle",
  answers: 2,
  recordingMs: 15500,
  spanMs: 10000,
  speechMs: 8000,
  gaps: 1,
  gapMs: 1000,
  words: 8,
  pitchTurns: 1,
  pitchSum: 14,
  endingTurns: 1,
  endingSum: 2,
};
it("combines durations before calculating rates, counting only measured endings", () => {
  expect(deliveryRates(totals)).toEqual({
    speechShare: 0.8,
    gapsPerMinute: 6,
    pace: 48,
    pitch: 1.4,
    level: 2,
  });
  expect(deliveryRates({ ...totals, spanMs: 4000, speechMs: 3000 }).pace).toBeNull();
  expect(deliveryRates({ ...totals, spanMs: 6400, speechMs: 5000, words: 12 }).pace).toBe(113);
});

it("compares only earlier records with matching conditions", () => {
  const current = totals;
  const exercise = "conversation-interview";
  function entry(
    id: number,
    changes: Partial<Benchmark> = {},
    scene = exercise,
    language: SpokenLanguage = "English",
  ): HistoryItem {
    const summary = {
      exercise: scene,
      language,
      followUp: false,
      durationMs: null,
      speechMs: null,
      gaps: null,
      wpm: null,
      conversation: { ...current, ...changes },
    };
    return { id, createdMs: id * 100, hasAudio: false, hasText: false, summary };
  }
  const entries = [
    entry(9),
    entry(8, { mode: "manual" }),
    entry(7, { difficulty: "everyday" }),
    entry(6, { model: "gpt-6-luna" }),
    entry(5, {}, "conversation-personal"),
    entry(4, {}, exercise, "Arabic"),
    entry(3),
    entry(2),
  ];
  expect(previousConversation(current, exercise, "English", entries, 9)?.createdMs).toBe(300);
  expect(previousConversation(current, exercise, "English", entries, 2)).toBeUndefined();
});
