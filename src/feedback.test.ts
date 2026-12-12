import { expect, it } from "vitest";
import { languageNotes, wordsPerMinute } from "./feedback";

it("ignores a repair, a fragment and a conversational use of like", () => {
  for (const text of [
    "Thursday, after the fix.",
    "I like the idea.",
    "We was, sorry, we were ready.",
  ]) {
    expect(languageNotes(text)).toEqual([]);
  }
});

it("grounds each wording suggestion in the current transcript", () => {
  const sentence = "We was late due to the fact that the train broke down.";
  const notes = languageNotes(sentence);
  expect(notes.map((n) => n.evidence)).toEqual(["We was", "due to the fact that"]);
  for (const note of notes) expect(sentence).toContain(note.evidence);
  expect(languageNotes("We were late because the train broke down.")).toEqual([]);
});

it("uses elapsed time and declines to estimate short samples", () => {
  expect(wordsPerMinute("We can’t release until the last two tests pass today.", 10_000)).toBe(60);
  expect(wordsPerMinute("Okay then", 800)).toBeNull();
});
