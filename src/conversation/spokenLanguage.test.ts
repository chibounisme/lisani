import { expect, it } from "vitest";
import { parseReview } from "../live/analysis";
import { languageName, spokenLanguage } from "./spokenLanguage";

function review(field: string) {
  return parseReview(
    `Review one. ${field} Clarity yes answer one. The day was clear. Relevance yes answer one. The question was answered. Goal insufficient answer zero. No outcome was specified. Next. Try suggesting a time. End review.`,
    1,
  );
}

it("uses the speaker's language independently of the language of the feedback", () => {
  for (const language of ["English", "Arabic", "French", "Spanish", "Mixed"]) {
    expect(review(`Language ${language}.`)).toMatchObject({
      language,
      text: "Try suggesting a time.",
      observations: [],
    });
  }
  expect(review("Language: French,")?.language).toBe("French");
  expect(review("Language Tunisian Arabic.")?.language).toBe("Arabic");
  expect(languageName("Mixed", "ar")).toBe("لغات متعددة");
  expect(languageName("French", "ar")).toBe("الفرنسية");
});

it("records recognized languages beyond the old picker with localized display names", () => {
  const detected = spokenLanguage("Italian");
  expect(detected).toBe("it");
  expect(languageName(detected, "en")).toBe("Italian");
  expect(languageName(detected, "ar")).toBe("الإيطالية");
  expect(review("Language Japanese.")?.language).toBe("ja");
});

it("keeps usable feedback without guessing a language or retaining unrecognized text", () => {
  for (const field of ["", "Language Unknown.", "Language private input."]) {
    const result = review(field);
    expect(result?.language).toBe("Unknown");
    expect(result?.assessment.clarity.evidence).toEqual([1]);
    expect(JSON.stringify(result)).not.toContain("private input");
  }
});
