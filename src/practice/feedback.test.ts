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

it("does not treat the object of another verb as the subject", () => {
  for (const phrase of [
    "What I told you was true.",
    "The last thing we sent you was the draft.",
    "Anyone who knows it has a backup.",
    "I asked if you was the example in the exercise.",
    "My teammate said “we was late”.",
    "We was, we were early.",
    "We was… we were late.",
  ])
    expect(languageNotes(phrase)).toEqual([]);
  expect(languageNotes("We walked home. She don't live far.")[0]?.evidence).toBe("She don't");
  expect(languageNotes("You was late.")[0]?.evidence).toBe("You was");
});

it("doesn't mistake a preference for a repair", () => {
  expect(languageNotes("We was ready. I'd rather wait here.")[0]?.evidence).toBe("We was");
  expect(languageNotes("We was ready. I meant we were ready.")).toEqual([]);
});

it("holds back English edits and pace on mixed scripts", () => {
  const mixed = "We was late لأن القطار تأخّر more than a few minutes.";
  expect(languageNotes(mixed)).toEqual([]);
  expect(wordsPerMinute(mixed, 15000)).toBeNull();
  expect(wordsPerMinute("Renée was waiting at the café for two friends.", 10000)).toBe(54);
});
