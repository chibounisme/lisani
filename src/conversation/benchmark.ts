import { countWords, gapRate, pace } from "../practice/feedback";
import type { Answer } from "../practice/useAnswers";
import type { ConversationClient, Scene, Setup } from "./api";
import type { Model } from "./partners";
import type { SpokenLanguage } from "./spokenLanguage";

export const dimensions = ["clarity", "relevance", "goal"] as const;
export type Dimension = (typeof dimensions)[number];
export type Rating = "yes" | "partly" | "no" | "insufficient";
export type Judgment = { rating: Rating; reason: string; evidence: number[] };
export type Assessment = { answers: number } & Record<Dimension, Judgment>;
export type Feedback =
  | { text: string; assessment: Assessment; language: Setup["language"] }
  | { error: "tooLong" | "incomplete" | "failed" };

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

export type Response = Conditions & {
  answer: Answer;
  language: SpokenLanguage;
  scene?: Scene;
  prompt: string;
  number: number;
  offset: number;
  completed: boolean;
  earlier?: Benchmark;
};

function accumulate(turn: Response, previous?: Benchmark): Benchmark {
  const { answer, model, difficulty, mode } = turn;
  const { delivery } = answer;
  if (delivery?.signal !== "usable" || !turn.completed || answer.take.interrupted)
    throw new Error("Only completed, usable answers contribute to a conversation.");
  // Early clips can expire before the review identifies the spoken language.
  const words = countWords(answer.text);
  const { pitchChange, ending } = delivery;
  return {
    version: 1,
    model,
    difficulty,
    mode,
    answers: (previous?.answers ?? 0) + 1,
    recordingMs: (previous?.recordingMs ?? 0) + answer.take.durationMs,
    spanMs: (previous?.spanMs ?? 0) + delivery.spanMs,
    speechMs: (previous?.speechMs ?? 0) + delivery.speechMs,
    gaps: (previous?.gaps ?? 0) + delivery.gaps.length,
    gapMs: delivery.gaps.reduce((ms, gap) => ms + gap.endMs - gap.startMs, previous?.gapMs ?? 0),
    words: !words || previous?.words === null ? null : (previous?.words ?? 0) + words,
    pitchTurns: (previous?.pitchTurns ?? 0) + Number(!!pitchChange),
    pitchSum: (previous?.pitchSum ?? 0) + Math.round(Math.abs(pitchChange?.semitones ?? 0) * 10),
    endingTurns: (previous?.endingTurns ?? 0) + Number(!!ending),
    endingSum: (previous?.endingSum ?? 0) + (ending?.differenceDb ?? 0),
  };
}

export function appendTurn(
  list: Response[],
  turn: Omit<Response, "completed" | "offset" | "number">,
) {
  const previous = list.at(-1);
  const number = (previous?.number ?? 0) + 1;
  const offset = previous && turn.answer.followUp ? previous.offset : number - 1;
  const next = [...list, { ...turn, number, offset, completed: false }];
  if (next.length > 6) {
    const oldest = next.shift();
    const first = next[0];
    // Retain totals for the evicted take, without its words or audio.
    if (first && oldest?.completed && oldest.offset === first.offset)
      next[0] = { ...first, earlier: accumulate(oldest, oldest.earlier) };
  }
  return next;
}

export function conversationSummary(
  responses: Response[],
  selected: Response,
  feedback?: Feedback,
) {
  const turns = responses.filter((r) => r.offset === selected.offset && r.completed);
  const current = responses.at(-1)?.offset === selected.offset;
  const changed = turns.some((r) => r.answer.corrected);
  const evaluation =
    current && feedback && !("error" in feedback) && !changed ? feedback : undefined;
  let totals = turns[0]?.earlier;
  for (const turn of turns) totals = accumulate(turn, totals);
  if (totals && selected.language !== "English") totals.words = null;
  if (totals && evaluation) {
    const { clarity, relevance, goal } = evaluation.assessment;
    totals.assessment = { clarity: clarity.rating, relevance: relevance.rating, goal: goal.rating };
  }
  return {
    totals,
    evaluation,
    changed: !!feedback && !("error" in feedback) && current && changed,
    pending: turns.some((turn) => turn.answer.pending),
    replayable: turns.length,
  };
}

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

export async function assess(
  client: ConversationClient,
  last?: Response,
): Promise<Feedback | undefined> {
  try {
    const reply = await client.reply({ kind: "feedback" });
    if (!reply) return;
    if (
      !reply.assessment ||
      !last?.completed ||
      reply.assessment.answers !== last.number - last.offset
    )
      return { error: "incomplete" };
    return { text: reply.text, assessment: reply.assessment, language: client.setup.language };
  } catch (cause) {
    if (cause === "The conversation is too long for a complete review.")
      return { error: "tooLong" };
    if (cause === "The partner couldn’t confirm the complete conversation.")
      return { error: "incomplete" };
    return { error: "failed" };
  }
}
