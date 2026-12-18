import { formats } from "./format";

const rules = new Intl.PluralRules("ar");

type Forms = { one: string; two: string; few: string; many: string; other: string };

// Arabic singular and dual nouns already express the quantity.
export function arabicCount(n: number, forms: Forms) {
  const plural = rules.select(n);
  if (plural === "one" || plural === "two") return forms[plural];
  const noun = plural === "few" || plural === "many" ? forms[plural] : forms.other;
  return `${formats.ar.number(n)} ${noun}`;
}
