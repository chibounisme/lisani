import { IntlMessageFormat } from "intl-messageformat";
import type { Language } from "./languages";

export function localize<T>(build: (language: Language) => T): Record<Language, T> {
  return { en: build("en"), ar: build("ar") };
}

const system = new Intl.Locale(new Intl.DateTimeFormat().resolvedOptions().locale);
const regions = { en: system.language === "en" ? system : "en", ar: "ar-EG" };

// Playback time, model identifiers and prices use 0–9 in both languages.
export const locales = localize((language) =>
  new Intl.Locale(regions[language], { numberingSystem: "latn" }).toString(),
);

const templates = localize(() => new Map<string, IntlMessageFormat>());

export function message(
  language: Language,
  template: string,
  values: Record<string, string | number>,
): string {
  const cache = templates[language];
  let formatter = cache.get(template);
  if (!formatter) {
    formatter = new IntlMessageFormat(template, locales[language], undefined, { ignoreTag: true });
    cache.set(template, formatter);
  }
  const result = formatter.format<string>(values);
  return Array.isArray(result) ? result.join("") : result;
}
