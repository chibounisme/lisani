import type { Language } from "../i18n/messages";

// Preserve the original history keys so new calls can be compared with old ones.
const legacy = { en: "English", ar: "Arabic", fr: "French", es: "Spanish" } as const;
type LanguageCode = string & { readonly languageCode: unique symbol };
export type SpokenLanguage =
  (typeof legacy)[keyof typeof legacy] | LanguageCode | "Mixed" | "Unknown";

const names = {
  en: new Intl.DisplayNames("en", { type: "language", fallback: "none" }),
  ar: new Intl.DisplayNames("ar", { type: "language", fallback: "none" }),
};

const labels = new Map<string, SpokenLanguage>();
for (const [code, name] of Object.entries(legacy)) {
  labels.set(code, name);
  labels.set(name.toLowerCase(), name);
}
labels.set("tunisian arabic", "Arabic");
labels.set("mixed", "Mixed");
labels.set("mixed languages", "Mixed");
labels.set("unknown", "Unknown");

// Only retain recognized language identifiers from the private review, never model prose.
export function spokenLanguage(label?: string): SpokenLanguage {
  if (!label) return "Unknown";
  const key = label.trim().toLowerCase();
  const known = labels.get(key);
  if (known) return known;
  const alphabet = "abcdefghijklmnopqrstuvwxyz";
  for (const first of alphabet) {
    for (const second of alphabet) {
      const code = (first + second) as LanguageCode;
      const name = names.en.of(code)?.toLowerCase();
      if (name && (name === key || code === key)) return code;
    }
  }
  return "Unknown";
}

export function languageName(value: SpokenLanguage, locale: Language) {
  if (value === "Mixed") return locale === "ar" ? "لغات متعددة" : "Mixed languages";
  if (value === "Unknown") return locale === "ar" ? "لغة غير محددة" : "Language undetermined";
  const code = Object.entries(legacy).find(([, name]) => value === name)?.[0] ?? value;
  return names[locale].of(code) ?? names.en.of(code) ?? code;
}
