import { expect, it } from "vitest";
import { wordsPerMinute } from "./pace";

it("uses elapsed time and declines to estimate short samples", () => {
  expect(wordsPerMinute("We can’t release until the last two tests pass today.", 10_000)).toBe(60);
  expect(wordsPerMinute("Okay then", 800)).toBeNull();
});

it("holds back pace on mixed scripts", () => {
  const mixed = "We was late لأن القطار تأخّر more than a few minutes.";
  expect(wordsPerMinute(mixed, 15000)).toBeNull();
  expect(wordsPerMinute("Renée was waiting at the café for two friends.", 10000)).toBe(54);
});

it("counts written Arabic words without treating vowel marks as extra words", () => {
  const text = "نحبّ نبدّل الموعد ونجي غدوة مع العشرة في الصباح.";
  expect(wordsPerMinute(text, 10000, "Arabic")).toBe(54);
  expect(wordsPerMinute(text, 10000, "Latin")).toBeNull();
  expect(wordsPerMinute(`${text} merci`, 10000, "Arabic")).toBeNull();
  expect(wordsPerMinute(text, 4999, "Arabic")).toBeNull();
});
