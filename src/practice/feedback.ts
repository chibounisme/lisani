export function hasNonLatinText(text: string) {
  return /[^\p{Script=Latin}\P{Letter}]/u.test(text);
}

export function afterRepair(text: string) {
  const parts = text.split(
    /\b(?:sorry|actually|i mean|let me rephrase|i meant|rather(?=,))\b[, .…]*/i,
  );
  return parts.at(-1)?.trim() ?? "";
}

export type LanguageNote = { evidence: string; suggestion: string; focus: string };

const edits = [
  [
    /^(we|they|you) was\b(?![,\s.…]+\1 were\b)/im,
    "Agreement",
    "In formal English, these pronouns usually take “were”. Listen back before changing your wording.",
  ],
  [
    /^(he|she|it) don['’]t\b(?![,\s.…]+\1 doesn['’]t\b)/im,
    "Agreement",
    "For a formal audience, try “doesn’t” with this subject.",
  ],
  [
    /^(I|we|they) has\b(?![,\s.…]+\1 have\b)/im,
    "Agreement",
    "For formal English, try “have” with this subject.",
  ],
  [
    /\bdue to the fact that\b/i,
    "Word choice",
    "Try “because” and listen for whether the reason is easier to follow.",
  ],
  [/\bat this point in time\b/i, "Word choice", "Would “now” carry the same meaning here?"],
  [
    /\bin (my|our) opinion[,]? (i|we) (think|believe)\b/i,
    "Opening",
    "Try keeping one introduction to your point.",
  ],
  [
    /\b(in order to)\b/i,
    "Word choice",
    "If you mean purpose, try “to” here and compare the two versions.",
  ],
  [
    /\b(very|really|so)(?:[ ,]+\1){2,}\b/i,
    "Emphasis",
    "Was this repetition deliberate? Try stressing the word that follows and compare.",
  ],
] as const;

export function languageNotes(text: string): LanguageNote[] {
  if (hasNonLatinText(text)) return [];
  const sentences = afterRepair(text).replace(/([.!?…])\s+/g, "$1\n");
  return edits.flatMap(([pattern, focus, suggestion]) => {
    const evidence = sentences.match(pattern)?.[0];
    return evidence ? [{ focus, evidence, suggestion }] : [];
  });
}

export function wordsPerMinute(text: string, durationMs: number): number | null {
  if (hasNonLatinText(text)) return null;
  const words = text.match(/[\p{L}\d]+(?:['’-][\p{L}\d]+)*/gu)?.length ?? 0;
  if (words < 8 || durationMs < 5000 || !Number.isFinite(durationMs)) return null;
  return Math.round((words * 60_000) / durationMs);
}
