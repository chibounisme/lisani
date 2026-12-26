import { invoke } from "@tauri-apps/api/core";
import type { Scene } from "../conversation/api";
import type { Assessment, Benchmark } from "../conversation/benchmark";
import type { SpokenLanguage } from "../conversation/spokenLanguage";
import type { Segment, Take } from "../desktop";
import { historyTitles } from "../i18n/history";
import type { Language } from "../i18n/messages";
import { rates, type Summary, summarize } from "../practice/feedback";
import { type Frame, type Moment, visualEvidence } from "../practice/moments";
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
export type SavedReview = {
  scene: Scene;
  answerNumber: number;
  feedback?: { text: string; assessment: Assessment; language?: "English" | "Arabic" };
};
export type Keep = {
  review?: boolean;
  audio?: boolean;
  all?: boolean;
  camera?: boolean;
  text?: boolean;
  note?: string;
};

function checkpoints(answer: Answer, keep: Keep, transcript: string | null) {
  if (!keep.audio || answer.take.interrupted || answer.signal !== "usable") return {};
  const frames = keep.camera ? answer.frames : undefined;
  const phrases =
    transcript && !answer.corrected && answer.segments.map((p) => p.text).join(" ") === transcript
      ? answer.segments
      : undefined;
  const moments: Moment[] = [];
  for (const { kind, startMs, endMs, status, original, suggestion } of answer.moments ?? []) {
    if (answer.corrected && kind !== "pause") continue;
    if (
      ["block", "pause", "visual"].includes(kind) &&
      !answer.delivery?.gaps.some((g) => g.startMs === startMs && g.endMs === endMs)
    )
      continue;
    if (kind === "grammar" || kind === "clarity") {
      if (
        phrases &&
        original &&
        suggestion &&
        phrases.some((p) => p.startMs < endMs && p.endMs > startMs && p.text.includes(original))
      )
        moments.push({ kind, startMs, endMs, status, original, suggestion });
      continue;
    }
    if (
      (kind === "visual" || kind === "articulation") &&
      !visualEvidence(frames, { startMs, endMs })
    )
      continue;
    // No quoted words travel with an audio-only marker.
    moments.push({ kind, startMs, endMs, status });
  }
  return {
    ...(phrases?.length && { phrases }),
    ...(moments.length && { moments }),
  };
}

function recording(answer: Answer, keep: Keep) {
  const transcript = keep.text && answer.text ? answer.text : null;
  return {
    audioId: keep.audio ? answer.take.id : null,
    transcript,
    ...checkpoints(answer, keep, transcript),
    markMs: keep.audio ? (answer.bookmark ?? null) : null,
  };
}

export function buildSave(
  exercise: string,
  language: SpokenLanguage,
  answer: Answer,
  ratings: Ratings,
  keep: Keep,
  conversation?: Benchmark,
  review?: SavedReview,
  others: { answerNumber: number; answer: Answer }[] = [],
) {
  const selected = recording(answer, keep);
  const keepCamera = !!(
    keep.audio &&
    keep.camera &&
    answer.frames?.length &&
    !answer.take.interrupted &&
    answer.signal === "usable"
  );
  const batch =
    keep.audio && keep.all && conversation && review && others.length
      ? {
          selectedNumber: review.answerNumber,
          others: others.map(({ answerNumber, answer }) => ({
            answerNumber,
            ...recording(answer, { audio: true, text: !!selected.transcript, camera: keepCamera }),
          })),
        }
      : undefined;
  return {
    summary: {
      ...summarize(exercise, language, answer),
      ...ratings,
      ...(conversation && { conversation }),
    },
    ...(keep.review && conversation && review ? { review } : {}),
    ...selected,
    ...(keepCamera && { keepCamera: true }),
    ...(batch && { batch }),
    reflection: keep.note?.trim() || null,
  };
}

export type SaveRequest = ReturnType<typeof buildSave>;
export type HistoryItem = {
  id: number;
  createdMs: number;
  summary: (Summary & Ratings & { conversation?: Benchmark }) | null;
  hasReview?: boolean;
  listener?: string | null;
  hasAudio: boolean;
  hasText: boolean;
};

export function previousConversation(
  current: Benchmark,
  exercise: string,
  language: SpokenLanguage,
  entries: HistoryItem[],
  beforeId = Infinity,
) {
  if (language === "Unknown" || language === "Mixed") return;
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
  if (
    !current.language ||
    current.language === "Unknown" ||
    current.language === "Mixed" ||
    !current.exercise.startsWith("conversation-") ||
    !rates(current)
  )
    return;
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

export type Details = Pick<SaveRequest, "transcript" | "reflection" | "markMs"> & {
  take: Take | null;
  selectedNumber?: number;
  answerNumbers?: number[];
  phrases?: Segment[];
  frames?: Frame[];
  moments?: Moment[];
  review?: SavedReview | null;
};

// A confirmed deletion can outlive Progress when the speaker starts another practice.
let pendingRemoval: Promise<void> | undefined;

export const history = {
  async all() {
    if (pendingRemoval) await Promise.allSettled([pendingRemoval]);
    return invoke<HistoryItem[]>("history");
  },
  details: (id: number, answerNumber?: number) =>
    invoke<Details>("session_details", { id, answerNumber }),
  async save(request: SaveRequest) {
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
  const name = previousTitle(exercise, language) ?? copy.personal;
  if (entry.summary.exercise.startsWith("retry-")) return copy.retry(name);
  return exercise === "personal" || exercise === entry.summary.exercise ? name : copy.ai(name);
}
