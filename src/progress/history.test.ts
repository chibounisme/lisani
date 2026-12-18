import { expect, it } from "vitest";
import type { Answer } from "../practice/useAnswers";
import { buildSave, type HistoryItem, title } from "./history";

const answer: Answer = {
  take: { id: 16, durationMs: 12_000, waveform: [0.4], interrupted: false },
  text: "The two customers need the checkout to work before we launch.",
  pending: false,
  signal: "usable",
  segments: [],
  corrected: true,
  bookmark: 350,
  delivery: {
    signal: "usable",
    gaps: [],
    speechMs: 9000,
    spanMs: 9000,
    pitchChange: null,
    pitchHz: null,
    ending: null,
  },
};

it("a summary omits every optional part of a take", () => {
  const result = buildSave("release", "English", answer, { clarity: 3 }, {});
  expect(result).toEqual({
    summary: {
      exercise: "release",
      followUp: false,
      language: "English",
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
it("only saves a marked moment when the speaker keeps the recording", () => {
  expect(
    buildSave("release", "English", { ...answer, followUp: true }, {}, { audio: true }),
  ).toMatchObject({
    audioId: 16,
    markMs: 350,
    transcript: null,
  });
  const entry = buildSave("personal", "English", answer, {}, { text: true });
  expect(entry.transcript).toBe(answer.text);
  expect(entry.summary.durationMs).toBe(answer.take.durationMs);
  expect(entry.audioId).toBeNull();
  expect(entry.markMs).toBeNull();
});

it.each(["quiet", "noSpeech", "clipping", "interrupted", "unavailable"] as const)(
  "keeps the reason for missing measurements (%s) without saving audio, text or error details",
  (signal) => {
    const take = { ...answer, signal, delivery: undefined, message: "A private error" };
    const saved = buildSave("release", "English", take, {}, {});
    expect(saved.summary).toMatchObject({ signal, speechMs: null, gaps: null, wpm: null });
    expect(saved.audioId).toBeNull();
    expect(saved.transcript).toBeNull();
    expect(JSON.stringify(saved)).not.toContain(take.message);
  },
);

it("saves only the ratings the speaker supplied and treats a blank note as absent", () => {
  const saved = buildSave("drill-directions", "English", answer, { ease: 1 }, { note: "  " });
  expect(saved.summary.ease).toBe(1);
  expect(saved.summary.clarity).toBeUndefined();
  expect(saved.reflection).toBeNull();
});

it("saves the recording length without a pace estimate for other languages", () => {
  const entry = buildSave("personal", "French", answer, {}, {});
  expect(entry.summary.durationMs).toBe(answer.take.durationMs);
  expect(entry.summary.wpm).toBeNull();
  expect(entry.transcript).toBeNull();
});

it("preserves labels for archived sessions and AI conversations", () => {
  const entry = {
    id: 1,
    createdMs: 1,
    summary: buildSave("conversation-release", "English", answer, {}, {}).summary,
    hasAudio: false,
    hasText: false,
  } satisfies HistoryItem;
  expect(title(entry)).toBe("Ship or wait? · AI conversation");
  const archived = { ...entry.summary, durationMs: null, speechMs: null, gaps: null, wpm: null };
  expect(title({ ...entry, summary: archived, hasText: true })).toBe(
    "Ship or wait? · AI conversation",
  );
  for (const [exercise, label] of [
    ["call", "Move an appointment"],
    ["drill-call", "Practice call"],
    ["drill-verse", "Read a verse"],
    ["conversation-discussion", "A difference of opinion · AI conversation"],
    ["conversation-plans", "Say what works for you · AI conversation"],
    ["conversation-boundary", "Say no to a friend · AI conversation"],
    ["conversation-personal", "Your rehearsal · AI conversation"],
    ["conversation-introduction", "Your first call · AI conversation"],
    ["retry-personal", "Your rehearsal · Solo retry"],
  ] as const)
    expect(title({ ...entry, summary: { ...entry.summary, exercise } })).toBe(label);
  expect(title({ ...entry, summary: { ...entry.summary, exercise: "drill-audience" } })).toBe(
    "Switch audiences",
  );
});

it("switches current and archived titles without changing the saved exercise or partner language", () => {
  const entry = {
    id: 5,
    createdMs: 100,
    summary: buildSave("conversation-interview", "Spanish", answer, {}, {}).summary,
    hasAudio: false,
    hasText: false,
  };
  expect(title(entry, "ar")).toBe("مقابلة عمل · محادثة مع الذكاء الاصطناعي");
  expect(title(entry, "en")).toBe("Job interview · AI conversation");
  expect(entry.summary).toMatchObject({ exercise: "conversation-interview", language: "Spanish" });
  const archived = { ...entry, summary: { ...entry.summary, exercise: "retry-drill-verse" } };
  expect(title(archived, "ar")).toBe("قراءة بيت من الشعر · إعادة المحاولة بمفردك");
  expect(title(archived, "en")).toBe("Read a verse · Solo retry");
  expect(title({ ...entry, summary: null }, "ar")).toBe("ملخّص غير مقروء");
});
