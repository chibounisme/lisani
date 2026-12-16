import { expect, it } from "vitest";
import type { Answer } from "../practice/useAnswers";
import { buildSave, type Entry, hasSummary, title } from "./history";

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

it("skips empty typed summaries and keeps a chosen reflection, note or answer", () => {
  const typed = { ...answer, take: null, delivery: undefined };
  expect(hasSummary(typed, {}, {})).toBe(false);
  expect(hasSummary(typed, { clarity: undefined }, { note: "  " })).toBe(false);
  expect(hasSummary(typed, { clarity: 2 }, {})).toBe(true);
  expect(hasSummary(typed, {}, { note: "Keep it short." })).toBe(true);
  expect(hasSummary(typed, {}, { text: true })).toBe(true);
  expect(hasSummary(answer, {}, {})).toBe(true);
});

it("preserves labels for archived sessions and AI conversations", () => {
  const entry: Entry = {
    id: 1,
    createdMs: 1,
    summary: buildSave("conversation-release", false, answer, {}, {}).summary,
    hasAudio: false,
    hasText: false,
  };
  expect(title(entry)).toBe("Ship or wait? · AI conversation");
  for (const [exercise, label] of [
    ["call", "Move an appointment"],
    ["drill-call", "Practice call"],
    ["drill-verse", "Read a verse"],
    ["conversation-personal", "Your rehearsal · AI conversation"],
    ["retry-personal", "Your rehearsal · Solo retry"],
  ] as const)
    expect(title({ ...entry, summary: { ...entry.summary, exercise } })).toBe(label);
  expect(title({ ...entry, summary: { ...entry.summary, exercise: "drill-audience" } })).toBe(
    "Switch audiences",
  );
});
