import { expect, it } from "vitest";
import { buildSave, type HistoryItem, previousAnswer } from "../progress/history";
import { rates, type Summary, summarize } from "./feedback";
import type { Answer } from "./useAnswers";

const answer: Answer = {
  take: { id: 4, durationMs: 10000, waveform: [], interrupted: false },
  text: "I can meet on Tuesday, sorry, Thursday at three.",
  pending: false,
  segments: [],
  delivery: {
    signal: "usable",
    speechMs: 7500,
    gaps: [{ startMs: 4000, endMs: 4800 }],
    spanMs: 8500,
    pitchChange: null,
    pitchHz: null,
    ending: null,
  },
};

it.each(["personal", "interview", "drill-call", "boundary", "introduction"])(
  "%s uses the same measures for each detected language",
  (id) => {
    const exercise = `conversation-${id}`;
    for (const language of [
      "English",
      "Arabic",
      "French",
      "Spanish",
      "Mixed",
      "Unknown",
    ] as const) {
      for (const followUp of [false, true]) {
        const take = { ...answer, followUp };
        const summary = summarize(exercise, language, take);
        expect(summary).toEqual({
          exercise,
          language,
          followUp,
          durationMs: 10000,
          speechMs: 7500,
          gaps: 1,
          wpm: language === "English" ? 54 : null,
        });
        expect(rates(summary)).toEqual({ speechShare: 0.75, gapsPerMinute: 6 });
        const request = buildSave(exercise, language, take, {}, {});
        expect(request.summary).toEqual(summary);
        expect(request.transcript).toBeNull();
        expect(request.audioId).toBeNull();
      }
    }
  },
);

const current = summarize("conversation-interview", "English", answer);

it("normalizes by total recording time, preserving zero and withholding short rates", () => {
  expect(rates({ ...current, durationMs: 20000, speechMs: 15000, gaps: 2 })).toEqual(
    rates(current),
  );
  expect(rates({ ...current, gaps: 0 })?.gapsPerMinute).toBe(0);
  expect(rates({ ...current, durationMs: 4999, speechMs: 4000 })?.gapsPerMinute).toBeNull();
  expect(rates({ ...current, durationMs: 5000, speechMs: 4000 })?.gapsPerMinute).toBe(12);
});

it("a correction changes pace alone, including when the estimate disappears", () => {
  for (const [text, wpm] of [
    ["I can’t meet on Tuesday. Can we try Thursday instead?", 60],
    ["Thursday please.", null],
    ["I can only meet next Thursday at الساعة three.", null],
  ] as const) {
    const corrected = summarize(current.exercise, "English", { ...answer, corrected: true, text });
    expect(corrected).toEqual({ ...current, wpm });
  }
});

it("rejects interruptions even when a usable delivery is supplied", () => {
  const interrupted = summarize(current.exercise, "English", {
    ...answer,
    take: { ...answer.take, interrupted: true },
  });
  expect(interrupted).toMatchObject({
    signal: "interrupted",
    speechMs: null,
    gaps: null,
    wpm: null,
  });
  expect(rates(interrupted)).toBeNull();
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
  ] as const) {
    const invalid = { ...current, ...patch };
    expect(previousAnswer(invalid, [entry(1, invalid)])).toBeUndefined();
    expect(previousAnswer(current, [entry(1, invalid)])).toBeUndefined();
  }
});
