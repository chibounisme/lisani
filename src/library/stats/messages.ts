import ar from "../../i18n/locales/ar/stats.json" with { type: "json" };
import en from "../../i18n/locales/en/stats.json" with { type: "json" };
import { messages } from "../../i18n/messages";
import { outcomes } from "../../i18n/outcomes";
import { localize, message } from "../../i18n/translate";
import { messages as library } from "../messages";

const catalog = { en, ar };

export const statsCopy = localize((language) => {
  const copy = catalog[language];
  const { insight, recent } = copy;
  return {
    ...copy,
    goal: outcomes[language].goal,
    clarity: outcomes[language].clarity,
    ease: messages[language].ease,
    quote: library[language].quote,
    insight: {
      goal: (count: number, total: number) => message(language, insight.goal, { count, total }),
      clarity: (count: number, total: number) =>
        message(language, insight.clarity, { count, total }),
      ease: (count: number, total: number) => message(language, insight.ease, { count, total }),
      delivery: (median: string) => message(language, insight.delivery, { median }),
      pace: (median: string) => message(language, insight.pace, { median }),
    },
    unit: (value: string) => message(language, copy.unit, { value }),
    words: (value: string) => message(language, copy.words, { value }),
    span: (value: string) => message(language, copy.span, { value }),
    coverage: (used: number, total: number) => message(language, copy.coverage, { used, total }),
    jump: (time: string) => message(language, copy.jump, { time }),
    reviewerVersion: (reviewer: string, version: string) =>
      message(language, copy.reviewerVersion, { reviewer, version }),
    recent: {
      ...recent,
      outOf: (count: string) => message(language, recent.outOf, { count }),
    },
  };
});
