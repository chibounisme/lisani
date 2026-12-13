import { expect, it } from "vitest";
import { afterRepair, longestGap, wordsPerMinute } from "./feedback";

it("keeps the final wording after a repair without treating a preference as a correction", () => {
  expect(afterRepair("We was, sorry, we were ready.")).toBe("we were ready.");
  expect(afterRepair("Tuesday, I meant Friday.")).toBe("Friday.");
  expect(afterRepair("I'd rather wait.")).toBe("I'd rather wait.");
});

it("uses elapsed time and declines to estimate short samples", () => {
  expect(wordsPerMinute("We can’t release until the last two tests pass today.", 10_000)).toBe(60);
  expect(wordsPerMinute("Okay then", 800)).toBeNull();
});

it("shares the first of two equal longest pauses and omits an absent pause", () => {
  const short = { startMs: 1200, endMs: 1500 };
  const first = { startMs: 2000, endMs: 3000 };
  const other = { startMs: 4200, endMs: 5200 };
  expect(longestGap([])).toBeUndefined();
  expect(longestGap([short, first, other])).toBe(first);
});

it("holds back pace on mixed scripts", () => {
  const mixed = "We was late لأن القطار تأخّر more than a few minutes.";
  expect(wordsPerMinute(mixed, 15000)).toBeNull();
  expect(wordsPerMinute("Renée was waiting at the café for two friends.", 10000)).toBe(54);
});
