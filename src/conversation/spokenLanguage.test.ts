import { expect, it } from "vitest";
import { languageName, spokenLanguage, spokenTag } from "./spokenLanguage";

it("preserves previous language labels and recognizes Tunisian Arabic", () => {
  for (const language of ["English", "Arabic", "French", "Spanish", "Mixed"]) {
    expect(spokenLanguage(language)).toBe(language);
  }
  for (const key of ["aeb", "Tunisian Arabic", "ar-TN"])
    expect(spokenLanguage(key)).toBe("Tunisian Arabic");
  expect(languageName("Tunisian Arabic", "ar")).toBe("العربية التونسية");
  expect(languageName("Mixed", "ar")).toBe("لغات متعددة");
  expect(languageName("French", "ar")).toBe("الفرنسية");
});

it("recognizes additional languages with localized display names", () => {
  const detected = spokenLanguage("Italian");
  expect(detected).toBe("it");
  expect(languageName(detected, "en")).toBe("Italian");
  expect(languageName(detected, "ar")).toBe("الإيطالية");
  expect(spokenLanguage("Japanese")).toBe("ja");
});

it("only accepts a saved combination by its local key and never guesses the language of a line", () => {
  for (const [key, en, ar] of [
    ["aeb+fr", "Tunisian Arabic and French", "العربية التونسية والفرنسية"],
    ["aeb+en", "Tunisian Arabic and English", "العربية التونسية والإنجليزية"],
    ["fr+en", "French and English", "الفرنسية والإنجليزية"],
    ["aeb+fr+en", "Tunisian Arabic, French and English", "العربية التونسية والفرنسية والإنجليزية"],
  ] as const) {
    const saved = spokenLanguage(key);
    expect(languageName(saved, "en")).toBe(en);
    expect(languageName(saved, "ar")).toBe(ar);
    expect(spokenLanguage(en)).toBe("Unknown");
    expect(spokenTag(key, "وقتاش؟")).toBeUndefined();
    expect(spokenTag(key, "Bonjour")).toBeUndefined();
  }
  expect(spokenLanguage("aeb+unknown")).toBe("Unknown");
});

it("rejects unrecognized language labels without retaining their contents", () => {
  for (const field of ["", "Unknown", "private input"])
    expect(spokenLanguage(field)).toBe("Unknown");
});

it("gives known speech a language tag without guessing for mixed or missing words", () => {
  expect(spokenTag("Tunisian Arabic", "وقتاش يواتيك؟")).toBe("ar-TN");
  expect(spokenTag("Arabic", "صباح الخير")).toBe("ar");
  expect(spokenTag("French", "Bonjour")).toBe("fr");
  expect(spokenTag("English", "Hello")).toBe("en");
  expect(spokenTag("Italian", "Ciao")).toBe("it");
  expect(spokenTag("English", "")).toBeUndefined();
  expect(spokenTag("French", "صباح الخير")).toBeUndefined();
  expect(spokenTag("Tunisian Arabic", "نحب موعد jeudi")).toBeUndefined();
  for (const label of ["Unknown", "Mixed", "unrecognized", ""])
    expect(spokenTag(label, "Hello")).toBeUndefined();
});
