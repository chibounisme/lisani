import type { Language } from "./languages";
import ar from "./locales/ar/errors.json" with { type: "json" };
import en from "./locales/en/errors.json" with { type: "json" };

const errors = { en, ar };
type ErrorKey = keyof typeof en;

export function errorCode(key: ErrorKey) {
  return `error.${key}` as const;
}

// Keep the code in state until render so an open error follows a language change.
export function errorValue(cause: unknown) {
  return typeof cause === "string" ? cause : errorCode("generic");
}

export function explain(language: Language, cause: unknown) {
  const value = errorValue(cause);
  if (!value.startsWith("error.")) return value;
  const key = value.slice("error.".length);
  const copy = errors[language];
  return Object.hasOwn(copy, key) ? copy[key as ErrorKey] : copy.generic;
}
