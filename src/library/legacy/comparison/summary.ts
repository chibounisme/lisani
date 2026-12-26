import type { SpokenLanguage } from "../../../conversation/spokenLanguage";
import type { Delivery } from "../../../desktop";
import { gapRate } from "../../../insights/speech/pace";

export type Summary = {
  exercise: string;
  followUp: boolean;
  signal?: Exclude<Delivery["signal"], "usable"> | "unavailable";
  speechMs: number | null;
  gaps: number | null;
  wpm: number | null;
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
