import { invoke } from "@tauri-apps/api/core";
import type { Benchmark } from "../conversation/benchmark";
import type { Partner } from "../conversation/partners";
import { preparedScenarios } from "../conversation/scenes";
import type { Take } from "../desktop";
import { historyTitles } from "../i18n/history";
import type { Language } from "../i18n/messages";
import { sceneTitle } from "../i18n/scenes";
import { rates, type Summary, summarize } from "../practice/feedback";
import type { Answer } from "../practice/useAnswers";
import { previousTitle } from "./previousTitle";

export const areas = [
  "clarity",
  "findingWords",
  "ease",
  "reasoning",
  "expression",
  "participation",
] as const;
export type Area = (typeof areas)[number];
export type Ratings = Partial<Record<Area, number>>;
export type Keep = { audio?: boolean; text?: boolean; note?: string };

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

export function title(entry: HistoryItem, language: Language = "en") {
  const copy = historyTitles[language];
  if (!entry.summary) return copy.unreadable;
  const exercise = entry.summary.exercise.replace(/^(?:conversation|retry)-/, "");
  if (exercise === "free") return copy.free;
  if (exercise === "call") return copy.call;
  const name =
    previousTitle(exercise, language) ??
    (preparedScenarios.some((s) => s.id === exercise)
      ? sceneTitle(language, exercise)
      : copy.personal);
  if (entry.summary.exercise.startsWith("retry-")) return copy.retry(name);
  return exercise === entry.summary.exercise ? name : copy.ai(name);
}
