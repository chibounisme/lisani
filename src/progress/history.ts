import { invoke } from "@tauri-apps/api/core";
import { scenarios } from "../conversation/scenes";
import type { Take } from "../desktop";
import { drillTitle } from "../drills/modes";
import { exercises } from "../practice/exercises";
import { wordsPerMinute } from "../practice/feedback";
import type { Answer } from "../practice/useAnswers";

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
      wpm: take && delivery && english ? wordsPerMinute(text, take.durationMs) : null,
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
  summary: Save["summary"] | null;
  hasAudio: boolean;
  hasText: boolean;
};
export type Entry = HistoryItem & { summary: Save["summary"] };
export type Details = Pick<Save, "transcript" | "reflection" | "markMs"> & { take: Take | null };
export const history = {
  all: () => invoke<HistoryItem[]>("history"),
  details: (id: number) => invoke<Details>("session_details", { id }),
  save: (request: Save) => invoke<number>("save_session", { request }),
  remove: (id: number) => invoke<void>("delete_session", { id }),
  clear: () => invoke<void>("delete_history", { confirmed: true }),
};

export function title(entry: HistoryItem) {
  if (!entry.summary) return "Unreadable summary";
  const exercise = entry.summary.exercise.replace(/^conversation-/, "");
  if (exercise === "free") return "Voice recording";
  return (
    drillTitle(exercise) ??
    exercises.find((e) => e.id === exercise)?.title ??
    scenarios.find((s) => s.id === exercise)?.title ??
    "Your rehearsal"
  );
}

export function comparisons(entries: Entry[]) {
  const groups = new Map<string, Entry[]>();
  for (const entry of entries) {
    const { exercise, followUp } = entry.summary;
    if (followUp || !exercises.some((e) => e.id === exercise)) continue;
    const group = groups.get(exercise) ?? [];
    if (group.length < 3) group.push(entry);
    groups.set(exercise, group);
  }
  return Array.from(groups.values())
    .filter((group) => group.length === 3)
    .map((group) => group.reverse());
}
