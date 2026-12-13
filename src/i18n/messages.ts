import type { Topic } from "../practice/exercises";
import { format } from "./format";

export const pages = {
  today: "Today",
  practice: "Practice",
  progress: "Progress",
  dictation: "Dictation",
  settings: "Settings",
};

export const skills = {
  impromptu: "On the spot",
  work: "At work",
  everyday: "Everyday life",
  expression: "Pace & expression",
} satisfies Record<Topic, string>;

export const navigation = {
  main: "Main",
  newRehearsal: "New rehearsal",
  showSidebar: "Show sidebar",
  hideSidebar: "Hide sidebar",
  start: "Start practice",
  all: "All exercises",
  surprise: "Surprise me",
};

export const actions = {
  close: "Close",
  cancel: "Cancel",
  continue: "Continue",
  end: "End practice",
  finish: "Finish",
  retry: "Try again",
};

export function timingSummary({
  durationMs,
  speechMs,
  gap,
}: {
  durationMs: number;
  speechMs: number;
  gap?: { startMs: number; endMs: number };
}) {
  const seconds = (ms: number) => format.secondsValue(ms / 1000);
  const speech = `Speech ${seconds(speechMs)} s of ${seconds(durationMs)} s`;
  return gap
    ? `${speech} · Longest pause ${seconds(gap.startMs)} to ${seconds(gap.endMs)} s`
    : speech;
}

export function breathPace(count: number) {
  const seconds = format.count(count);
  return `${seconds}s in · ${seconds}s out`;
}

export function takeLabel(index: number, answers: { followUp?: boolean }[]) {
  const part = answers[index]?.followUp ? "Follow-up" : "Answer";
  const openings = answers.filter((answer) => !answer.followUp);
  if (openings.length < 2) return part;
  const round = answers.slice(0, index + 1).filter((answer) => !answer.followUp).length;
  return `Take ${format.count(round)} · ${part}`;
}
