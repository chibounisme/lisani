import { invoke } from "@tauri-apps/api/core";
import type { Scene } from "../../conversation/api";
import type { Segment, Take } from "../../desktop";
import type { Language } from "../../i18n/languages";
import type { Frame, Moment } from "./answers/moments";
import type { Assessment, Benchmark } from "./comparison/benchmark";
import type { Summary } from "./comparison/summary";
import { historyTitles } from "./messages/history";
import { previousTitle } from "./previousTitle";

export const areas = [
  "clarity",
  "findingWords",
  "ease",
  "reasoning",
  "expression",
  "participation",
] as const;
type Area = (typeof areas)[number];
type Ratings = Partial<Record<Area, number>>;
type SavedReview = {
  scene: Scene;
  answerNumber: number;
  feedback?: { text: string; assessment: Assessment; language?: "English" | "Arabic" };
};
export type HistoryItem = {
  id: number;
  createdMs: number;
  summary: (Summary & Ratings & { conversation?: Benchmark }) | null;
  hasReview?: boolean;
  listener?: string | null;
  hasAudio: boolean;
  hasText: boolean;
};

export type Details = {
  transcript: string | null;
  reflection: string | null;
  markMs: number | null;
  audioUnavailable?: boolean;
  take: Take | null;
  selectedNumber?: number;
  answerNumbers?: number[];
  phrases?: Segment[];
  frames?: Frame[];
  moments?: Moment[];
  review?: SavedReview | null;
};

// A confirmed deletion can outlive History when the speaker starts another practice.
let pendingRemoval: Promise<void> | undefined;

export const history = {
  async all() {
    if (pendingRemoval) await Promise.allSettled([pendingRemoval]);
    return invoke<HistoryItem[]>("history");
  },
  details: (id: number, answerNumber?: number) =>
    invoke<Details>("session_details", { id, answerNumber }),
  async remove(id: number) {
    if (pendingRemoval) return pendingRemoval;
    pendingRemoval = invoke<void>("delete_session", { id });
    try {
      await pendingRemoval;
    } finally {
      pendingRemoval = undefined;
    }
  },
};

export function practiceTitles(entry: HistoryItem, language: Language) {
  const copy = historyTitles[language];
  if (!entry.summary) return { list: copy.unreadable, heading: copy.unreadable };
  const exercise = entry.summary.exercise.replace(/^(?:conversation|retry)-/, "");
  if (exercise === "free") return { list: copy.free, heading: copy.free };
  if (exercise === "call") return { list: copy.call, heading: copy.call };
  const heading = previousTitle(exercise, language);
  const name = heading ?? copy.personal;
  if (entry.summary.exercise.startsWith("retry-")) return { list: copy.retry(name), heading };
  const list =
    exercise === "personal" || exercise === entry.summary.exercise ? name : copy.ai(name);
  return { list, heading };
}

export function title(entry: HistoryItem, language: Language = "en") {
  return practiceTitles(entry, language).list;
}
