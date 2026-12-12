import { expect, it } from "vitest";
import type { Answer } from "../practice/useAnswers";
import { buildSave, comparisons, type Entry } from "./history";

const answer: Answer = {
  take: { id: 16, durationMs: 12_000, waveform: [0.4], interrupted: false },
  text: "The two customers need the checkout to work before we launch.",
  pending: false,
  segments: [],
  source: "speaker",
  bookmark: 350,
  delivery: { signal: "usable", gaps: [], speechMs: 9000, pitchHz: null, ending: null },
};

it("a summary omits every optional part of a take", () => {
  const result = buildSave("release", false, answer, { clarity: 3 }, {});
  expect(result).toEqual({
    summary: {
      exercise: "release",
      followUp: false,
      durationMs: 12000,
      speechMs: 9000,
      gaps: 0,
      wpm: 55,
      clarity: 3,
    },
    audioId: null,
    transcript: null,
    markMs: null,
    reflection: null,
  });
});
it("keeps only the selected media and never generates timing data for a typed answer", () => {
  expect(buildSave("release", true, answer, {}, { audio: true })).toMatchObject({
    audioId: 16,
    markMs: 350,
    transcript: null,
  });
  const typed = { ...answer, take: null, delivery: undefined };
  const entry = buildSave("personal", false, typed, {}, { text: true });
  expect(entry.transcript).toBe(answer.text);
  expect(entry.summary.wpm).toBeNull();
  expect(entry.markMs).toBeNull();
});
it("compares the last three takes of the same opening question only", () => {
  const entry: Entry = {
    id: 3,
    createdMs: 1,
    summary: buildSave("release", false, answer, { ease: 2 }, {}).summary,
    hasAudio: false,
    hasText: false,
  };
  const other = { ...entry, summary: { ...entry.summary, followUp: true } };
  const personal = { ...entry, summary: { ...entry.summary, exercise: "personal" } };
  expect(comparisons([entry, other, entry, personal, personal, personal])).toEqual([]);
  const set = comparisons([entry, other, entry, entry, entry]);
  expect(set).toHaveLength(1);
  expect(set[0]?.map((e) => e.summary.ease)).toEqual([2, 2, 2]);
});
