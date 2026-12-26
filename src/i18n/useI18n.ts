import { createContext, use } from "react";
import type { Benchmark } from "../conversation/benchmark";
import { languageName, type SpokenLanguage } from "../conversation/spokenLanguage";
import { explain } from "../desktop";
import { arabicError } from "./errors";
import { formats } from "./format";
import { type Language, messages } from "./messages";

export const AppLanguage = createContext<Language>("en");

const levels: Record<Benchmark["difficulty"], string> = {
  gentle: "سهل",
  everyday: "اعتيادي",
  challenging: "صعب",
};

function locale(language: Language) {
  const ar = language === "ar";
  return {
    language,
    ...messages[language],
    format: formats[language],
    // Empty dir=auto controls default to LTR, including an Arabic placeholder.
    fieldDirection: (text?: string) => (text?.trim() ? "auto" : ar ? "rtl" : "ltr"),
    explain: ar ? arabicError : explain,
    languageName: (value: SpokenLanguage) => languageName(value, language),
    difficultyName: (value: Benchmark["difficulty"]) =>
      ar ? levels[value] : value.charAt(0).toUpperCase() + value.slice(1),
  };
}

const locales = { en: locale("en"), ar: locale("ar") };
export function useI18n() {
  return locales[use(AppLanguage)];
}
