import type { SpokenLanguage } from "../../../conversation/spokenLanguage";
import type { HistoryItem } from "../history";
import type { Benchmark } from "./benchmark";
import { rates, type Summary } from "./summary";

export function previousConversation(
  current: Benchmark,
  exercise: string,
  language: SpokenLanguage,
  entries: HistoryItem[],
  beforeId = Infinity,
) {
  if (exercise === "conversation-call" || language === "Unknown" || language === "Mixed") return;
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
    current.exercise === "conversation-call" ||
    current.exercise === "conversation-personal" ||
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
