import { expect, it } from "vitest";
import type { Answer } from "../practice/useAnswers";
import { buildSave, comparisons, type Entry, title } from "./history";

const answer: Answer = {
  take: { id: 16, durationMs: 12_000, waveform: [0.4], interrupted: false },
  text: "The two customers need the checkout to work before we launch.",
  pending: false,
  signal: "usable",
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

it("keeps chosen words and audio without estimating pace when English analysis is off", () => {
  const keep = { audio: true, text: true };
  const saved = buildSave("conversation-release", false, answer, {}, keep, false);
  expect(saved.summary).toMatchObject({ speechMs: 9000, gaps: 0, wpm: null });
  expect(saved.audioId).toBe(16);
  expect(saved.transcript).toBe(answer.text);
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
  expect(entry.summary).not.toHaveProperty("signal");
  expect(entry.markMs).toBeNull();
});

it.each(["quiet", "noSpeech", "clipping", "interrupted", "unavailable"] as const)(
  "keeps the reason for missing measurements (%s) without saving audio, text or error details",
  (signal) => {
    const take = { ...answer, signal, delivery: undefined, message: "A private error" };
    const saved = buildSave("release", false, take, {}, {});
    expect(saved.summary).toMatchObject({ signal, speechMs: null, gaps: null, wpm: null });
    expect(saved.audioId).toBeNull();
    expect(saved.transcript).toBeNull();
    expect(JSON.stringify(saved)).not.toContain(take.message);
  },
);

it("saves only the ratings the speaker supplied and treats a blank note as absent", () => {
  const saved = buildSave("drill-directions", false, answer, { ease: 1 }, { note: "  " });
  expect(saved.summary.ease).toBe(1);
  expect(saved.summary.clarity).toBeUndefined();
  expect(saved.reflection).toBeNull();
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
  const partner = { ...entry, summary: { ...entry.summary, exercise: "conversation-release" } };
  expect(title(partner)).toBe(title(entry));
  expect(comparisons([entry, partner, entry])).toEqual([]);
  expect(comparisons([partner, partner, partner])).toEqual([]);
  for (const exercise of ["personal", "free", "drill-audience", "drill-directions", "test-call"]) {
    const different = { ...entry, summary: { ...entry.summary, exercise } };
    expect(comparisons([entry, other, entry, different, different, different])).toEqual([]);
  }
  const set = comparisons([entry, other, entry, entry, entry]);
  expect(set).toHaveLength(1);
  expect(set[0]?.map((e) => e.summary.ease)).toEqual([2, 2, 2]);
});
