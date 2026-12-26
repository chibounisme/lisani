import { expect, it } from "vitest";
import { reviewed } from "../live/checkpoints";
import type { Answer } from "../practice/useAnswers";
import {
  buildSave,
  type HistoryItem,
  previousAnswer,
  previousConversation,
} from "../progress/history";
import {
  appendTurn,
  type Benchmark,
  conversationSummary,
  deliveryRates,
  type Feedback,
  type Response,
} from "./benchmark";
import type { SpokenLanguage } from "./spokenLanguage";

function submit(
  list: Response[],
  language: SpokenLanguage = "English",
  followUp = true,
  patch: Partial<Answer> = {},
) {
  const id = (list.at(-1)?.number ?? 0) + 1;
  const next = appendTurn(list, {
    language,
    model: "gpt-realtime-2.1",
    difficulty: "gentle",
    mode: "hold",
    prompt: "Which time?",
    scene: { situation: "Confirm the time.", listener: "My manager" },
    answer: {
      take: { id, durationMs: 10000, waveform: [], interrupted: false },
      followUp,
      pending: false,
      delivery: {
        signal: "usable",
        speechMs: 6000,
        spanMs: 8000,
        gaps: [{ startMs: 1200, endMs: 2200 }],
        pitchHz: null,
        pitchChange: { startMs: 6000, endMs: 6600, semitones: -1.4 },
        ending: { startMs: 6000, endMs: 6600, differenceDb: 2 },
      },
      text: "Friday at two please.",
      segments: [],
      ...patch,
    },
  });
  const last = next.at(-1);
  if (!last) throw new Error("Missing turn");
  last.completed = true;
  return next;
}

function result(turns: Response[], feedback?: Feedback) {
  const selected = turns.at(-1);
  if (!selected) throw new Error("Missing answer");
  const { totals } = conversationSummary(turns, selected, feedback);
  if (!totals) throw new Error("Missing benchmark");
  return totals;
}

const rating = { rating: "yes", reason: "The day is clear.", evidence: [1] } as const;
const feedback: Feedback = {
  language: "English",
  text: "Try checking the time too.",
  assessment: {
    answers: 2,
    clarity: { ...rating, evidence: [1] },
    relevance: { ...rating, evidence: [1, 2] },
    goal: { rating: "partly", reason: "The time is missing.", evidence: [2] },
  },
};
it.each(["personal", "interview", "drill-call", "boundary", "introduction"])(
  "uses the same conversation benchmark for %s in all languages",
  (id) => {
    for (const language of [
      "English",
      "Arabic",
      "French",
      "Spanish",
      "Mixed",
      "Unknown",
    ] as const) {
      const turns = submit(submit([], language, false), language);
      const totals = result(turns, feedback);
      const last = turns.at(-1);
      if (!last) throw new Error("Missing last turn");
      const req = buildSave(
        `conversation-${id}`,
        language,
        last.answer,
        { clarity: 1 },
        {},
        totals,
      );
      expect(req.summary).toMatchObject({
        clarity: 1,
        conversation: {
          version: 1,
          answers: 2,
          recordingMs: 20000,
          spanMs: 16000,
          speechMs: 12000,
          gaps: 2,
          gapMs: 2000,
          assessment: { clarity: "yes", relevance: "yes", goal: "partly" },
        },
      });
      expect(JSON.stringify(req)).not.toMatch(/Friday|reason|evidence|Try checking|Confirm/);
      expect(deliveryRates(totals)).toEqual({
        speechShare: 0.75,
        gapsPerMinute: 7.5,
        pace: language === "English" ? 30 : null,
        pitch: 1.4,
        level: 2,
      });
    }
  },
);
it("combines durations before calculating rates, counting only measured endings", () => {
  const turns = submit(submit([]), "English", true, {
    delivery: {
      signal: "usable",
      speechMs: 2000,
      spanMs: 2000,
      gaps: [],
      pitchHz: null,
      pitchChange: null,
      ending: null,
    },
  });
  const totals = result(turns);
  expect(totals).toMatchObject({ pitchTurns: 1, endingTurns: 1, gapMs: 1000 });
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

it("keeps totals while discarding words and clips, including unavailable transcripts", () => {
  let turns = submit([], "English", false, { text: "" });
  for (let i = 1; i < 20; i++) turns = submit(turns);
  expect(turns.length).toBe(6);
  expect(turns[0]?.number).toBe(15);
  expect(result(turns)).toMatchObject({ answers: 20, speechMs: 120000, gaps: 20, words: null });
  expect(deliveryRates(result(turns)).pace).toBeNull();
  expect(turns[0]?.earlier).not.toHaveProperty("answer");
  const restart = submit(turns, "English", false);
  expect(result(restart)).toMatchObject({ answers: 1, words: 4 });
  const first = restart[0];
  if (!first) throw new Error("Missing first turn");
  expect(conversationSummary(restart, first).totals?.answers).toBe(20);
});
it("withholds dependent measures after a change and excludes a stopped turn", () => {
  const turns = submit(
    submit([], "English", false, { corrected: true, text: "I meant الجمعة please." }),
  );
  expect(result(turns, feedback)).toMatchObject({ words: null, answers: 2 });
  expect(result(turns, feedback)).not.toHaveProperty("assessment");
  const last = turns.at(-1);
  if (!last) throw new Error("Missing answer");
  last.completed = false;
  expect(result(turns)).toMatchObject({ answers: 1, gaps: 1 });
});
it("matches only complete conversation records under the same conditions", () => {
  const selected = submit([], "English", false);
  const first = selected[0];
  if (!first) throw new Error("Missing first");
  const sample = first.answer;
  const current = result(selected);
  const exercise = "conversation-interview";
  function entry(
    id: number,
    changes: Partial<Benchmark> = {},
    scene = exercise,
    language: SpokenLanguage = "English",
  ): HistoryItem {
    const summary = buildSave(scene, language, sample, {}, {}, { ...current, ...changes }).summary;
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

it("applies the language reported at review to this attempt, including expired answers", () => {
  let list = submit([], "Unknown", false);
  for (let i = 1; i < 8; i++) list = submit(list, "Unknown");
  expect(result(list).words).toBeNull();
  const english = reviewed(list, [], "English");
  expect(result(english)).toMatchObject({ answers: 8, words: 32 });
  const mixed = reviewed(submit(english, "Unknown", false), [], "Mixed");
  expect(mixed[0]?.language).toBe("English");
  expect(mixed.at(-1)?.language).toBe("Mixed");
  expect(result(mixed)).toMatchObject({ answers: 1, words: null });
  for (const language of ["Mixed", "Unknown"] as const) {
    const last = mixed.at(-1);
    if (!last) throw new Error("Missing last turn");
    const exercise = "conversation-personal";
    const summary = buildSave(exercise, language, last.answer, {}, {}, result(mixed)).summary;
    const entries = [{ id: 1, createdMs: 1, hasAudio: false, hasText: false, summary }];
    expect(previousConversation(result(mixed), exercise, language, entries)).toBeUndefined();
    expect(previousAnswer(summary, entries)).toBeUndefined();
  }
});
