import { invoke } from "@tauri-apps/api/core";
import type { Benchmark } from "../conversation/benchmark";
import type { Partner } from "../conversation/partners";
import { scenarios } from "../conversation/scenes";
import type { Take } from "../desktop";
import { rates, type Summary, summarize } from "../practice/feedback";
import type { Answer } from "../practice/useAnswers";
import { previousTitle } from "./previousTitle";

export const questions = {
  clarity: "My point came through clearly.",
  findingWords: "I found the words I wanted.",
  ease: "I felt comfortable speaking.",
  reasoning: "I explained my reasons.",
  expression: "My voice carried the meaning.",
  participation: "I spoke up outside practice this week.",
};
export type Area = keyof typeof questions;
export type Ratings = Partial<Record<Area, number>>;
export const areas = Object.keys(questions) as Area[];
export const levels = ["Not yet", "Partly", "Yes"];
export type Keep = { audio?: boolean; text?: boolean; note?: string };

export const signalNotes = {
  clipping: "Parts of the recording reached the microphone limit.",
  interrupted: "The recording was interrupted. Some audio is missing.",
  noSpeech: "There wasn’t enough clear speech to measure.",
  quiet: "The recording was very quiet.",
  unavailable: "Lisani couldn’t measure this recording.",
};

export function buildSave(
  exercise: string,
  language: Partner["language"],
  answer: Answer,
  ratings: Ratings,
  keep: Keep,
  conversation?: Benchmark,
) {
  const { take, text, bookmark } = answer;
  const audioId = keep.audio ? take.id : null;
  return {
    summary: {
      ...summarize(exercise, language, answer),
      ...ratings,
      ...(conversation && { conversation }),
    },
    audioId,
    transcript: keep.text && text ? text : null,
    markMs: audioId !== null ? (bookmark ?? null) : null,
    reflection: keep.note?.trim() || null,
  };
}

type Save = ReturnType<typeof buildSave>;
export type HistoryItem = {
  id: number;
  createdMs: number;
  summary: (Summary & Ratings & { conversation?: Benchmark }) | null;
  hasAudio: boolean;
  hasText: boolean;
};

export function previousConversation(
  current: Benchmark,
  exercise: string,
  language: Partner["language"],
  entries: HistoryItem[],
  beforeId = Infinity,
) {
  for (const { id, summary, createdMs } of entries) {
    const previous = summary?.conversation;
    if (
      id < beforeId &&
      summary?.exercise === exercise &&
      summary.language === language &&
      previous?.version === current.version &&
      previous.model === current.model &&
      previous.difficulty === current.difficulty &&
      previous.mode === current.mode
    )
      return { totals: previous, createdMs };
  }
}

export function previousAnswer(current: Summary, entries: HistoryItem[], beforeId = Infinity) {
  if (!current.language || !current.exercise.startsWith("conversation-") || !rates(current)) return;
  for (const { id, summary, createdMs } of entries) {
    if (
      id < beforeId &&
      summary?.exercise === current.exercise &&
      summary.language === current.language &&
      summary.followUp === current.followUp &&
      rates(summary)
    )
      return { summary, createdMs };
  }
}

export type Details = Pick<Save, "transcript" | "reflection" | "markMs"> & { take: Take | null };

// A confirmed deletion can outlive Progress when the speaker starts another practice.
let pendingRemoval: Promise<void> | undefined;

export const history = {
  async all() {
    if (pendingRemoval) await Promise.allSettled([pendingRemoval]);
    return invoke<HistoryItem[]>("history");
  },
  details: (id: number) => invoke<Details>("session_details", { id }),
  async save(request: Save) {
    if (pendingRemoval) await Promise.allSettled([pendingRemoval]);
    return invoke<number>("save_session", { request });
  },
  async remove(id: number | "all") {
    if (pendingRemoval) return pendingRemoval;
    pendingRemoval =
      id === "all"
        ? invoke<void>("delete_history", { confirmed: true })
        : invoke<void>("delete_session", { id });
    try {
      await pendingRemoval;
    } finally {
      pendingRemoval = undefined;
    }
  },
};

export function title(entry: HistoryItem) {
  if (!entry.summary) return "Unreadable summary";
  const exercise = entry.summary.exercise.replace(/^(?:conversation|retry)-/, "");
  if (exercise === "free") return "Voice recording";
  if (exercise === "call") return "Move an appointment";
  const name =
    previousTitle(exercise) ?? scenarios.find((s) => s.id === exercise)?.title ?? "Your rehearsal";
  if (entry.summary.exercise.startsWith("retry-")) return `${name} · Solo retry`;
  return exercise === entry.summary.exercise ? name : `${name} · AI conversation`;
}
