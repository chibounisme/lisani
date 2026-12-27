import { expect, it } from "vitest";
import type { Turn } from "../../records/call";
import { wordMatches } from "./words";

function utterance(text: string, extra?: Partial<Turn>): Turn {
  return { id: "one", speaker: "you", startMs: 50, endMs: 8000, text, ...extra };
}

it.each([
  ["I'm b-b-booking for tomorrow.", "b-b-booking"],
  ["Je... je voulais demander", "Je... je"],
  ["Je voulais... je voulais vous demander", "Je voulais... je voulais"],
  ["نحب نعرف، نحب نعرف وقتاش", "نحب نعرف، نحب نعرف"],
  ["I need to, I need to call her.", "I need to, I need to"],
  ["أنا، أنا نحب نبدّل", "أنا، أنا"],
  ["غدوة نـ نبدل je je peux", "je je"],
  ["ça c’est é-e\u0301", "é-e\u0301"],
])("keeps the exact spelling of %s", (text, quote) => {
  expect(wordMatches(utterance(text))).toEqual([
    { kind: "repeat", startMs: 50, endMs: 8000, text: quote },
  ]);
});

it("finds spoken hesitation words without splitting normal words or guessing a cause", () => {
  for (const word of ["Euh", "Um", "uhh", "erm", "أممم", "اممم"]) {
    expect(wordMatches(utterance(`I said ${word}, maybe`))).toMatchObject([
      { kind: "filler", text: word },
    ]);
  }
  for (const text of [
    "The theater is on a street.",
    "Umberto, أحسن أم أحلى؟",
    "متى تبدأ كأس أمم إفريقيا؟",
    "نحب نشوف كاس امم افريقيا.",
    "توجد أمم كثيرة.",
    "2026 2026",
    "That. That is a good question.",
    "re-read",
    "",
  ]) {
    expect(wordMatches(utterance(text))).toEqual([]);
  }
  expect(wordMatches(utterance("Can can you?", { speaker: "partner" }))).toEqual([]);
});

it("uses real caption timings, including fragmented words with overlapping timestamps", () => {
  const parts = [
    { startMs: 50, endMs: 900, text: "  I'd like " },
    { startMs: 1200, endMs: 1570, text: "a " },
    { startMs: 1170, endMs: 1630, text: "a" },
    { startMs: 1710, endMs: 2190, text: " minute, " },
    { startMs: 3000, endMs: 3090, text: "eu" },
    { startMs: 3120, endMs: 3280, text: "h" },
    { startMs: 6000, endMs: 7850, text: " to check.  " },
  ];
  const turn = utterance("I'd like a a minute, euh to check.", { fragments: parts });
  expect(wordMatches(turn)).toEqual([
    { kind: "repeat", startMs: 1170, endMs: 1630, text: "a a" },
    { kind: "filler", startMs: 3000, endMs: 3280, text: "euh" },
  ]);
  for (const changed of [{ original: "Previous" }, { fragments: parts.slice(1) }]) {
    expect(wordMatches({ ...turn, ...changed })).toMatchObject([
      { startMs: 50, endMs: 8000 },
      { startMs: 50, endMs: 8000 },
    ]);
  }
});

it("groups repeated syllables on a single coarse clip while preserving separate timings", () => {
  const text = "B-b-bike and t-time";
  expect(wordMatches(utterance(text))).toHaveLength(1);
  const fragments = [
    { startMs: 300, endMs: 700, text: "B-b-bike " },
    { startMs: 4400, endMs: 6000, text: "and t-time" },
  ];
  expect(wordMatches(utterance(text, { fragments }))).toMatchObject([
    { text: "B-b-bike", startMs: 300 },
    { text: "t-time", startMs: 4400 },
  ]);
});
