import { containsKey } from "../../conversation/api";

const word = /[\p{L}\p{M}\p{N}'’‐‑-]/u;
const numberStart = /^\p{N}/u,
  numberEnd = /\p{N}$/u;
const numericLeft = /(?:\p{N}[.:,،٫٬/]|[\p{Sc}+−%٪-]\s*)$/u;
const numericRight = /^(?:[.:,،٫٬/]\p{N}|\s*[\p{Sc}+−%٪-])/u;

export function clean(text: string, max = 360) {
  return (
    typeof text === "string" &&
    Array.from(text).length <= max &&
    !containsKey(text) &&
    !/[\p{Cc}\u200b-\u200f\u202a-\u202e\u2066-\u2069]/u.test(text)
  );
}

export const normalize = (text: string) =>
  text.replace(/[ـً-ٰٟ]/gu, "").replace(/[أإآ]/gu, (alef) => alef.normalize("NFD").slice(0, 1));

const figure = /(?:[\p{Sc}+−-]\s*)?\p{N}+(?:[.,:،٫٬/-]\p{N}+)*(?:\s*[\p{Sc}%٪])?/gu;

export function figuresMatch(text: string, line: string, reply = "") {
  const figures = text.match(figure);
  if (!figures) return true;
  const available = new Set([...(line.match(figure) ?? []), ...(reply.match(figure) ?? [])]);
  return figures.every((n) => available.has(n));
}

export function exactQuote(text: string, quote: string) {
  const at = text.indexOf(quote);
  if (
    !/[\p{L}\p{N}]/u.test(quote) ||
    quote.trim() !== quote ||
    at < 0 ||
    at !== text.lastIndexOf(quote)
  )
    return false;
  const left = text.slice(0, at);
  const right = text.slice(at + quote.length);
  if (word.test(Array.from(left).at(-1) ?? "") || word.test(Array.from(right)[0] ?? ""))
    return false;
  if (numberStart.test(quote) && numericLeft.test(left)) return false;
  if (numberEnd.test(quote) && numericRight.test(right)) return false;
  return true;
}

const negative =
  /^(?:not|no|never|cannot|without|\w+n['’]t|ne|pas|jamais|aucun\p{L}*|n['’]\p{L}+|sans|[وف]?(?:لن|ليس\p{L}*|لست\p{L}*|لم|لا|مش|موش|ما\p{L}*ش|ما|بلا|ب?دون))$/iu;

export function omitsNegation(text: string, quote: string) {
  const at = text.indexOf(quote);
  if (at < 0) return true;
  const boundary = /[.!?;,؟،؛\n]/u;
  const before = text.slice(0, at).split(boundary).at(-1);
  const after = text.slice(at + quote.length).split(boundary)[0];
  return [before, after].some((clause) =>
    normalize(clause ?? "")
      .split(/[^\p{L}'’]+/u)
      .some((word) => negative.test(word)),
  );
}

const nouns = new Set([
  "apple",
  "answer",
  "idea",
  "example",
  "appointment",
  "interview",
  "email",
  "invitation",
  "address",
  "alternative",
  "extra",
  "estimate",
  "extension",
  "agreement",
  "explanation",
  "earlier",
  "issue",
  "question",
  "report",
  "deadline",
  "meeting",
  "date",
  "change",
  "day",
  "week",
  "time",
  "job",
  "problem",
  "call",
  "request",
  "message",
  "reply",
  "minute",
  "coffee",
  "cup",
  "table",
  "seat",
  "name",
  "project",
]);
const phrases = [
  ["at moment", "at the moment"],
  ["on other hand", "on the other hand"],
  ["in middle of", "in the middle of"],
] as const;

// A suggestion must match one known edit byte for byte. Never rebuild a
// sentence from extracted tokens, especially across a language switch.
export function conservativeEdit(quote: string, suggestion: string) {
  if (!quote || !suggestion || quote === suggestion || /[\r\n]/.test(quote)) return "";
  for (const [from, to] of phrases) {
    if (exactQuote(quote, from) && quote.replace(from, to) === suggestion) return suggestion;
  }
  const article = /(?:^| )([Aa]n?) ([a-z]{2,})(?=$|[ ,.!?])/g;
  for (const match of quote.matchAll(article)) {
    const [, from, noun] = match;
    if (!from || !noun || !nouns.has(noun)) continue;
    const replacement = from[0] + (/^[aei]/.test(noun) ? "n" : "");
    const offset = match.index + match[0].indexOf(from);
    if (suggestion === quote.slice(0, offset) + replacement + quote.slice(offset + from.length))
      return suggestion;
  }
  return "";
}
