import ar from "./locales/ar/languages.json" with { type: "json" };
import en from "./locales/en/languages.json" with { type: "json" };

export const languages = { en, ar };
export type Language = keyof typeof languages;

export const directions = { en: "ltr", ar: "rtl" } as const;

export function appLanguage(value: unknown): Language {
  return value === "ar" ? "ar" : "en";
}
