import type { Model } from "../../../conversation/partners";
import { gapRate, pace } from "../../../insights/speech/pace";

export const dimensions = ["clarity", "relevance", "goal"] as const;
type Dimension = (typeof dimensions)[number];
type Rating = "yes" | "partly" | "no" | "insufficient";
type Judgment = { rating: Rating; reason: string; evidence: number[] };
export type Assessment = { answers: number } & Record<Dimension, Judgment>;
// Keep the original conditions when reading practices from older versions.
type Conditions = {
  model: Model;
  difficulty: "gentle" | "everyday" | "challenging";
  mode: "natural" | "manual" | "hold";
};
export type Benchmark = Conditions & {
  version: 1;
  answers: number;
  recordingMs: number;
  spanMs: number;
  speechMs: number;
  gaps: number;
  gapMs: number;
  words: number | null;
  pitchTurns: number;
  pitchSum: number;
  endingTurns: number;
  endingSum: number;
  assessment?: Record<Dimension, Rating>;
};

export function deliveryRates(totals: Benchmark) {
  const { spanMs, speechMs, gaps, words, pitchSum, pitchTurns, endingSum, endingTurns } = totals;
  return {
    speechShare: speechMs / spanMs,
    gapsPerMinute: gapRate(gaps, spanMs),
    pace: pace(words, spanMs),
    pitch: pitchTurns ? pitchSum / 10 / pitchTurns : null,
    level: endingTurns ? endingSum / endingTurns : null,
  };
}
