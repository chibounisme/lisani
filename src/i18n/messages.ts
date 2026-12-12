import type { Topic } from "../practice/exercises";
import { format } from "./format";

export const pages = {
  today: "Today",
  practice: "Practice",
  progress: "Progress",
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
  skills: "Skills",
  newRehearsal: "New rehearsal",
  showSidebar: "Show sidebar",
  hideSidebar: "Hide sidebar",
  featured: "Featured practice",
  start: "Start practice",
  duration: "5–10 min",
  explore: "Explore another skill",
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

export function takeLabel(index: number, answers: { followUp?: boolean }[]) {
  const part = answers[index]?.followUp ? "Follow-up" : "Answer";
  const openings = answers.filter((answer) => !answer.followUp);
  if (openings.length < 2) return part;
  const round = answers.slice(0, index + 1).filter((answer) => !answer.followUp).length;
  return `Take ${format.count(round)} · ${part}`;
}
