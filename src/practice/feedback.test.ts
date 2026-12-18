import { expect, it } from "vitest";
import { wordsPerMinute } from "./feedback";

it("uses elapsed time and declines to estimate short samples", () => {
  expect(wordsPerMinute("We can’t release until the last two tests pass today.", 10_000)).toBe(60);
  expect(wordsPerMinute("Okay then", 800)).toBeNull();
});

it("holds back pace on mixed scripts", () => {
  const mixed = "We was late لأن القطار تأخّر more than a few minutes.";
  expect(wordsPerMinute(mixed, 15000)).toBeNull();
  expect(wordsPerMinute("Renée was waiting at the café for two friends.", 10000)).toBe(54);
});
