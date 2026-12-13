import type { Span } from "../desktop";

export function longestGap(gaps: Span[]) {
  return gaps.reduce<Span | undefined>(
    (best, current) =>
      !best || current.endMs - current.startMs > best.endMs - best.startMs ? current : best,
    undefined,
  );
}

export function hasNonLatinText(text: string) {
  return /[^\p{Script=Latin}\P{Letter}]/u.test(text);
}

export function afterRepair(text: string) {
  const parts = text.split(
    /\b(?:sorry|actually|i mean|let me rephrase|i meant|rather(?=,))\b[, .…]*/i,
  );
  return parts.at(-1)?.trim() ?? "";
}

export function wordsPerMinute(text: string, durationMs: number): number | null {
  if (hasNonLatinText(text)) return null;
  const words = text.match(/[\p{L}\d]+(?:['’-][\p{L}\d]+)*/gu)?.length ?? 0;
  if (words < 8 || durationMs < 5000 || !Number.isFinite(durationMs)) return null;
  return Math.round((words * 60_000) / durationMs);
}
