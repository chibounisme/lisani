import { createContext, use } from "react";
import { languageName, type SpokenLanguage } from "../conversation/spokenLanguage";
import { explain } from "./errors";
import { formats } from "./format";
import { directions, type Language } from "./languages";
import { messages } from "./messages";
import { localize } from "./translate";

export const AppLanguage = createContext<Language>("en");

function locale(language: Language) {
  return {
    language,
    ...messages[language],
    format: formats[language],
    // Empty dir=auto controls default to LTR, including an Arabic placeholder.
    fieldDirection: (text?: string) => (text?.trim() ? "auto" : directions[language]),
    explain: (cause: unknown) => explain(language, cause),
    languageName: (value: SpokenLanguage) => languageName(value, language),
  };
}

const locales = localize(locale);
export function useI18n() {
  return locales[use(AppLanguage)];
}
