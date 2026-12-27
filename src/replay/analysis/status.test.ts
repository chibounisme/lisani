import { createElement as element } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { conversation } from "../../../tests/fixtures/conversation";
import type { Language } from "../../i18n/languages";
import { AppLanguage } from "../../i18n/useI18n";
import type { Call } from "../../records/call";
import { messages } from "./messages";
import { ReviewStatus } from "./ReviewStatus";

function status(call: Call, language: Language) {
  return renderToStaticMarkup(
    element(AppLanguage.Provider, { value: language }, element(ReviewStatus, { call })),
  );
}

for (const language of ["en", "ar"] as const) {
  const copy = messages[language];
  it(`does not imply an interrupted call was reviewed in ${language}`, () => {
    const call = conversation();
    call.status = "partial";
    call.review = undefined;
    const label = language === "en" ? "Incomplete recording" : "تسجيل غير مكتمل";
    expect(status(call, language)).toContain(label);
    call.status = "complete";
    expect(status(call, language)).toContain(copy.local);
  });

  it.each(["cancelled", "failed", "stale", "partial"] as const)(
    `reports a %s review on an interrupted call in ${language}`,
    (state) => {
      const call = conversation();
      if (!call.review) throw new Error("Missing review");
      call.status = "partial";
      call.review.state = state;
      expect(status(call, language)).toContain(copy[state]);
    },
  );

  it(`keeps an earlier review visible after a cancelled replacement in ${language}`, () => {
    const call = conversation();
    if (!call.review) throw new Error("Missing review");
    expect(status(call, language)).toBe("");
    call.previousReview = call.review;
    call.review = { ...call.review, state: "cancelled" };
    expect(status(call, language)).toContain(copy.earlier);
  });
}
