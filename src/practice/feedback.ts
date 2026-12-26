import type { SpokenLanguage } from "../conversation/spokenLanguage";
import type { Answer } from "./useAnswers";

const minimumRateMs = 5000;

export function countWords(text: string) {
  if (/[^\p{Script=Latin}\P{Letter}]/u.test(text)) return null;
  return text.match(/[\p{L}\d]+(?:['’-][\p{L}\d]+)*/gu)?.length ?? 0;
}
export function wordsPerMinute(text: string, durationMs: number): number | null {
  return pace(countWords(text), durationMs);
}

export function pace(words: number | null, durationMs: number): number | null {
  if (words == null || words < 8 || durationMs < minimumRateMs || !Number.isFinite(durationMs))
    return null;
  return Math.round((words * 60_000) / durationMs);
}

export function gapRate(gaps: number, durationMs: number) {
  return durationMs < minimumRateMs ? null : (gaps * 60_000) / durationMs;
}

export function summarize(exercise: string, language: SpokenLanguage, answer: Answer) {
  const { take, delivery, text } = answer;
  const signal = take.interrupted ? "interrupted" : (answer.signal ?? delivery?.signal);
  const usable = signal === "usable" && delivery?.signal === "usable";
  return {
    exercise,
    language,
    followUp: !!answer.followUp,
    durationMs: take.durationMs,
    ...(signal && signal !== "usable" ? { signal } : {}),
    speechMs: usable ? delivery.speechMs : null,
    gaps: usable ? delivery.gaps.length : null,
    wpm: usable && language === "English" ? wordsPerMinute(text, take.durationMs) : null,
  };
}

export type Summary = Omit<ReturnType<typeof summarize>, "durationMs" | "language"> & {
  durationMs: number | null;
  language?: SpokenLanguage;
};

export function rates({ durationMs, speechMs, gaps, signal }: Summary) {
  if (
    signal ||
    durationMs == null ||
    !Number.isFinite(durationMs) ||
    durationMs <= 0 ||
    speechMs == null ||
    !Number.isFinite(speechMs) ||
    speechMs <= 0 ||
    speechMs > durationMs ||
    gaps == null ||
    !Number.isInteger(gaps) ||
    gaps < 0 ||
    gaps * 400 > durationMs - speechMs
  )
    return null;
  return {
    speechShare: speechMs / durationMs,
    gapsPerMinute: gapRate(gaps, durationMs),
  };
}
