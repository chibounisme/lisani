import { invoke } from "@tauri-apps/api/core";
import { scenarios } from "../conversation/scenes";
import type { Take } from "../desktop";
import { wordsPerMinute } from "../practice/feedback";
import type { Answer } from "../practice/useAnswers";
import { previousTitle } from "./previousTitle";

export const questions = {
  ease: "I felt comfortable speaking.",
  clarity: "My point came through clearly.",
  findingWords: "I found the words I wanted.",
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
  followUp: boolean,
  answer: Answer,
  ratings: Ratings,
  keep: Keep,
  english = true,
) {
  const { take, delivery, text, bookmark, signal } = answer;
  const audioId = keep.audio && take ? take.id : null;
  return {
    summary: {
      exercise,
      followUp,
      ...ratings,
      ...(take && signal && signal !== "usable" ? { signal } : {}),
      durationMs: take?.durationMs ?? null,
      speechMs: delivery?.speechMs ?? null,
      gaps: delivery?.gaps.length ?? null,
      wpm: english && take && delivery ? wordsPerMinute(text, take.durationMs) : null,
    },
    audioId,
    transcript: keep.text && text ? text : null,
    markMs: audioId !== null ? (bookmark ?? null) : null,
    reflection: keep.note?.trim() || null,
  };
}

export function hasSummary(answer: Answer, ratings: Ratings, keep: Keep) {
  return Boolean(
    answer.take ||
      (keep.text && answer.text.trim()) ||
      keep.note?.trim() ||
      areas.some((key) => ratings[key]),
  );
}

type Save = ReturnType<typeof buildSave>;
export type HistoryItem = {
  id: number;
  createdMs: number;
  summary: Save["summary"] | null;
  hasAudio: boolean;
  hasText: boolean;
};
export type Entry = HistoryItem & { summary: Save["summary"] };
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
