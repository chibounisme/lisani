import { expect, it } from "vitest";
import { fragments } from "./fragments";
import { Transcript } from "./transcript";

function live(...events: [number, string, ("you" | "partner")?][]) {
  const transcript = new Transcript();
  for (const [startMs, text, speaker = "you"] of events) {
    transcript.add({ startMs, endMs: startMs + 200, text, speaker });
    transcript.turns();
  }
  return transcript.turns();
}
it("does not split a reply on a delayed empty caption from the other speaker", () => {
  const turns = live(
    [100, "Tomorrow"],
    [200, "Sure,", "partner"],
    [300, " "],
    [500, " we can do that.", "partner"],
  );
  expect(turns.map((t) => t.text)).toEqual(["Tomorrow", "Sure, we can do that."]);
  expect(turns[0]?.endMs).toBe(300);
});
it("a later full stop cannot erase a real reply or join the speaker's next answer", () => {
  const turns = live(
    [8000, "Thursday"],
    [8200, ", please"],
    [8400, "What time?", "partner"],
    [8800, "."],
    [9000, " Ten!"],
  );
  expect(turns.map((t) => t.text)).toEqual(["Thursday, please.", "What time?", "Ten!"]);
  expect(turns[0]?.endMs).toBe(8400);
  expect(turns[0]?.fragments?.every((f) => f.endMs <= 8400)).toBe(true);
});
it.each([
  ["Yes, please", " .The", " time is set.", "Yes, please. The time is set.", "The"],
  ["Yes, please ", ".Thank", " you", "Yes, please. Thank you", "Thank"],
  ["غدوة  ", "،", "يعيشك", "غدوة، يعيشك", "يعيشك"],
  ["It's 3 ", ".50", " each", "It's 3 .50 each", "50"],
  ["I’ll meet ", "José", " at 10:00.", "I’ll meet José at 10:00.", "José"],
  ["Je peux venir ", "?", " Merci !", "Je peux venir ? Merci !", "Merci"],
])(
  "normalizes misplaced separators while preserving lexical timestamps in %s",
  (a, b, c, expected, word) => {
    const [turn] = live([100, a], [300, b], [500, c]);
    if (!turn) throw new Error("Missing turn");
    expect(turn.text).toBe(expected);
    expect(
      turn.fragments
        ?.map((f) => f.text)
        .join("")
        .trim(),
    ).toBe(expected);
    const i = expected.indexOf(word);
    expect(fragments(turn)?.(i, i + word.length)?.startMs).toBe(b.includes(word) ? 300 : 500);
  },
);
