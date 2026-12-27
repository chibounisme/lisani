import { expect, it } from "vitest";
import { Captions } from "../live/captions";
import type { Caption } from "../live/session";
import { fragments } from "./fragments";
import { captionLines, Transcript } from "./transcript";

function part(
  startMs: number,
  endMs: number,
  text: string,
  speaker: Caption["speaker"] = "you",
  eventId?: string,
) {
  return { startMs, endMs, text, speaker, eventId };
}
it("keeps both voices when a brief acknowledgment overlaps a sentence", () => {
  const transcript = new Transcript();
  transcript.add(part(10, 710, " I need"));
  transcript.add(part(605, 912, "Okay", "partner"));
  transcript.add(part(816, 1251, " more time."));
  expect(captionLines(transcript.turns())).toEqual({ you: "I need more time.", partner: "Okay" });
  expect(transcript.turns()).toHaveLength(2);
  expect(transcript.turns()[0]?.fragments).toEqual([
    { startMs: 10, endMs: 710, text: " I need" },
    { startMs: 816, endMs: 1251, text: " more time." },
  ]);
});
it("retains repeats and code switching, discards only duplicate ids per speaker", () => {
  const transcript = new Transcript();
  for (const value of [
    part(1010, 1200, " I", "you", "a"),
    part(1210, 1680, " I", "you", "b"),
    part(1210, 1680, " I", "you", "b"),
    part(2800, 2900, "D’accord.", "partner", "a"),
    part(1800, 2200, " mean الخميس."),
    part(3000, 3100, "Thank"),
    part(3000, 3100, " you."),
  ])
    transcript.add(value);
  expect(transcript.turns().map((t) => t.text)).toEqual([
    "I I mean الخميس.",
    "D’accord.",
    "Thank you.",
  ]);
});
it("keeps the first and last of a long session and rejects invalid clocks", () => {
  const transcript = new Transcript();
  expect(transcript.add(part(-1, 100, "Old"))).toBe(false);
  expect(transcript.add(part(100, 100, "Old"))).toBe(false);
  expect(transcript.add(part(100, 101.4, "Bad"))).toBe(false);
  for (let i = 0; i < 1600; i++) {
    const at = i * 2300;
    transcript.add(part(at, at + 1900, `Turn ${i}`, i % 2 ? "partner" : "you"));
  }
  expect(transcript.turns()).toHaveLength(1600);
  expect(transcript.turns()[0]?.text).toBe("Turn 0");
  expect(captionLines(transcript.turns())).toEqual({ you: "Turn 1598", partner: "Turn 1599" });
});

it("preserves delivery order within one speaker even if approximate clocks regress", () => {
  const transcript = new Transcript();
  transcript.add(part(220, 710, " Please don’t", "you", "f1"));
  const preview = transcript.turns();
  transcript.add(part(210, 810, " book", "you", "f2"));
  transcript.add(part(725, 912, "Okay", "partner", "p1"));
  transcript.add(part(815, 1020, " Tuesday.", "you", "f3"));
  const line = transcript.turns()[0];
  expect(line).toMatchObject({
    id: "t1",
    text: "Please don’t book Tuesday.",
    startMs: 210,
    endMs: 1020,
  });
  expect(line?.fragments?.map((f) => f.text)).toEqual([" Please don’t", " book", " Tuesday."]);
  expect(preview[0]?.fragments).toHaveLength(1);
});

it("keeps the next reply separate even if a quick answer overlaps the greeting", () => {
  const transcript = new Transcript();
  transcript.add(part(0, 140, "Does Tuesday work?", "partner"));
  transcript.add(part(25, 90, "Thursday."));
  transcript.add(part(100, 880, "What time?", "partner"));
  expect(transcript.turns().map((t) => t.text)).toEqual([
    "Does Tuesday work?",
    "Thursday.",
    "What time?",
  ]);
  expect(captionLines(transcript.turns())).toEqual({ you: "Thursday.", partner: "What time?" });
});

it("allows both speakers to continue during overlap and separates a later reply", () => {
  const transcript = new Transcript();
  transcript.add(part(100, 250, "I’d like"));
  transcript.add(part(200, 1260, "Let me check.", "partner"));
  transcript.add(part(300, 1360, " another day."));
  transcript.add(part(1450, 1900, "Thursday?", "partner"));
  expect(transcript.turns().map((t) => t.text)).toEqual([
    "I’d like another day.",
    "Let me check.",
    "Thursday?",
  ]);
});

it("a published transcript remains a stable snapshot when a late fragment arrives", () => {
  const transcript = new Transcript();
  transcript.add(part(10, 710, "I"));
  const first = transcript.turns();
  transcript.add(part(720, 840, " I"));
  expect(first[0]).toMatchObject({
    text: "I",
    fragments: [{ text: "I", startMs: 10, endMs: 710 }],
  });
  expect(transcript.turns()[0]?.text).toBe("I I");
});

it.each([
  ["I don’t", " want to cancel."],
  ["ما نحبّش…", " نلغّي الموعد."],
  ["لا أريد", " أن ألغي الموعد."],
  ["Je ne veux pas...", " annuler."],
])("keeps the beginning of an unfinished thought after a long silence: %s", (before, after) => {
  const transcript = new Transcript();
  transcript.add(part(10, 710, before));
  transcript.add(part(7400, 9990, after));
  expect(transcript.turns()).toHaveLength(1);
  expect(captionLines(transcript.turns()).you).toBe(before + after);
});

it("keeps new sentences and actual replies distinct across pauses", () => {
  const transcript = new Transcript();
  transcript.add(part(10, 710, "يناسبك غدوة؟"));
  transcript.add(part(8500, 8700, "ولا"));
  transcript.add(part(9500, 11100, "بعد غدوة؟", "partner"));
  transcript.add(part(12100, 13300, "إي."));
  expect(transcript.turns().map((t) => t.text)).toEqual([
    "يناسبك غدوة؟",
    "ولا",
    "بعد غدوة؟",
    "إي.",
  ]);
});

function live(events: [number, string, "input" | "output"][]) {
  const captions = new Captions();
  const transcript = new Transcript();
  for (const [start_ms, delta, direction] of events) {
    const caption = captions.read({
      type: `session.${direction}_transcript.delta`,
      start_ms,
      end_ms: start_ms + 200,
      delta,
    });
    if (!caption) throw new Error("Invalid caption");
    transcript.add(caption);
    transcript.turns();
  }
  return transcript.turns();
}

it.each([8400, 8200])(
  "keeps punctuation with the last word at %i despite the next reply",
  (last) => {
    const turns = live([
      [7800, " Thursday", "input"],
      [last, ", please", "input"],
      [8400, "Sure", "output"],
      [8600, ".", "output"],
      [8800, ".", "input"],
      [8800, " What time", "output"],
      [9400, " on Thursday", "output"],
      [9600, "?", "output"],
      [13200, " Tomorrow", "input"],
    ]);
    expect(turns.map((turn) => turn.text)).toEqual([
      "Thursday, please.",
      "Sure. What time on Thursday?",
      "Tomorrow",
    ]);
    expect(turns[0]?.fragments?.at(-1)).toMatchObject({ text: ".", endMs: last + 200 });
    expect(turns[0]?.endMs).toBe(last + 200);
    expect(turns[1]).toMatchObject({ id: "t3", startMs: 8400, endMs: 9800 });
  },
);

it("removes the stray space before a comma without moving a single word", () => {
  const [line] = live([
    [13200, " Thursday", "input"],
    [13400, " at", "input"],
    [13600, " ten", "input"],
    [13800, " in the", "input"],
    [14200, " morning", "input"],
    [14400, " ", "input"],
    [15000, ", please", "input"],
    [15200, ". Thanks.", "input"],
  ]);
  if (!line) throw new Error("Missing transcript");
  expect(line.text).toBe("Thursday at ten in the morning, please. Thanks.");
  expect(
    line.fragments
      ?.map((p) => p.text)
      .join("")
      .trim(),
  ).toBe(line.text);
  const time = fragments(line);
  for (const [word, startMs] of [
    ["morning", 14200],
    ["please", 15000],
    ["Thanks", 15200],
  ] as const) {
    const start = line.text.indexOf(word);
    expect(time?.(start, start + word.length)).toEqual({ startMs, endMs: startMs + 200 });
  }
});

it("does not publish orphan punctuation as a spoken turn", () => {
  const transcript = new Transcript();
  transcript.add(part(0, 200, "."));
  transcript.add(part(300, 500, "All set.", "partner"));
  transcript.add(part(4000, 4200, " ؟"));
  expect(transcript.turns().map((t) => t.text)).toEqual(["All set."]);
});

it("does not let an orphan punctuation mark interrupt the other speaker", () => {
  const turns = live([
    [400, "Hello.", "output"],
    [600, ".", "input"],
    [600, " How can I help?", "output"],
  ]);
  expect(turns.map((t) => t.text)).toEqual(["Hello. How can I help?"]);
});

it.each([
  ["نحبّ غدوة ", "، يعيشك.", "نحبّ غدوة، يعيشك."],
  ["D’accord ", "? À 10 h !", "D’accord ? À 10 h !"],
  ["10 ", ",50 €", "10 ,50 €"],
  [".", "25", ".25"],
  ["٣٠ ", "٫٥", "٣٠ ٫٥"],
  ["I I ", "need this.", "I I need this."],
])("preserves words, amounts and language-specific spacing in %s", (before, after, text) => {
  const transcript = new Transcript();
  transcript.add(part(0, 200, before));
  transcript.add(part(200, 400, after));
  expect(transcript.turns().map((t) => t.text)).toEqual([text]);
});
