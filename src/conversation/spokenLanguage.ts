import type { Language } from "../i18n/messages";

// Preserve the original history keys so new calls can be compared with old ones.
const legacy = { en: "English", ar: "Arabic", fr: "French", es: "Spanish" } as const;
// Only an explicit choice can produce a key with "+". The native reviewer disallows it.
export const combinations = [
  { id: "aeb+fr", en: "Tunisian Arabic and French", ar: "العربية التونسية والفرنسية" },
  { id: "aeb+en", en: "Tunisian Arabic and English", ar: "العربية التونسية والإنجليزية" },
  { id: "fr+en", en: "French and English", ar: "الفرنسية والإنجليزية" },
  {
    id: "aeb+fr+en",
    en: "Tunisian Arabic, French and English",
    ar: "العربية التونسية والفرنسية والإنجليزية",
  },
] as const;

type LanguageCode = string & { readonly languageCode: unique symbol };
export type SpokenLanguage =
  | (typeof legacy)[keyof typeof legacy]
  | (typeof combinations)[number]["id"]
  | "Tunisian Arabic"
  | LanguageCode
  | "Mixed"
  | "Unknown";

const names = {
  en: new Intl.DisplayNames("en", { type: "language", fallback: "none" }),
  ar: new Intl.DisplayNames("ar", { type: "language", fallback: "none" }),
};

const labels = new Map<string, SpokenLanguage>();
for (const [code, name] of Object.entries(legacy)) {
  labels.set(code, name);
  labels.set(name.toLowerCase(), name);
}
for (const { id } of combinations) labels.set(id, id);
labels.set("tunisian arabic", "Tunisian Arabic");
labels.set("aeb", "Tunisian Arabic");
labels.set("ar-tn", "Tunisian Arabic");
labels.set("mixed", "Mixed");
labels.set("mixed languages", "Mixed");
labels.set("unknown", "Unknown");

// Only retain recognized language identifiers from the private review, never model prose.
export function spokenLanguage(label?: string): SpokenLanguage {
  if (!label) return "Unknown";
  const key = label.trim().toLowerCase();
  const known = labels.get(key);
  if (known) return known;
  if (/^[a-z]{2}$/.test(key) && names.en.of(key)) return key as LanguageCode;
  const alphabet = "abcdefghijklmnopqrstuvwxyz";
  for (const first of alphabet) {
    for (const second of alphabet) {
      const code = (first + second) as LanguageCode;
      const name = names.en.of(code)?.toLowerCase();
      if (name && name === key) return code;
    }
  }
  return "Unknown";
}

function languageCode(value: SpokenLanguage) {
  return Object.entries(legacy).find(([, name]) => value === name)?.[0] ?? value;
}

// A call's language can differ from individual lines, especially the first greeting.
export function spokenTag(label: string, text: string) {
  const value = spokenLanguage(label);
  if (!text || value === "Mixed" || value === "Unknown" || value.includes("+")) return;
  const tag = value === "Tunisian Arabic" ? "ar-TN" : languageCode(value);
  if (tag === "ar" || tag === "ar-TN") {
    if (/\p{Script=Latin}/u.test(text)) return;
  } else if (["en", "fr", "es"].includes(tag) && /\p{Script=Arabic}/u.test(text)) return;
  return tag;
}

export function languageName(value: SpokenLanguage, locale: Language) {
  const combination = combinations.find((item) => item.id === value);
  if (combination) return combination[locale];
  if (value === "Tunisian Arabic") return locale === "ar" ? "العربية التونسية" : value;
  if (value === "Mixed") return locale === "ar" ? "لغات متعددة" : "Mixed languages";
  if (value === "Unknown") return locale === "ar" ? "لغة غير محددة" : "Language undetermined";
  const code = languageCode(value);
  return names[locale].of(code) ?? names.en.of(code) ?? code;
}
