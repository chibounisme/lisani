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
  newRehearsal: "New rehearsal",
  start: "Start practice",
  guided: "Guided practice",
  conversations: "Conversation starters",
  allSkills: "All skills",
  surprise: "Surprise me",
};

export const actions = {
  close: "Close",
  cancel: "Cancel",
  continue: "Continue",
  end: "End practice",
  finish: "Finish",
  retry: "Try another take",
};

export const keyMessages = {
  title: "Saved keys",
  empty: "No saved keys",
  checking: "Checking for a key…",
  saved: "Key saved",
  add: "Add key",
  get: "Get an API key",
  manage: "Manage",
  retry: "Try again",
  replace: "Replace",
  remove: "Remove",
  confirm: "Remove key",
  openaiUses: "Conversations, coaching and transcription",
  label: (name: string) => `${name} API key`,
  replaceLabel: (name: string) => `Replace ${name} key`,
  removeLabel: (name: string) => `Remove ${name} key`,
  removeTitle: (name: string) => `Remove the ${name} key from Lisani?`,
  removeOpenAI:
    "You’ll need to add a key again for OpenAI conversations, coaching and transcription.",
  removePartner: (name: string) => `You’ll need to add a key again for conversations with ${name}.`,
  localOnly: "Removing it here won’t affect other apps.",
  replaced: (name: string) => `${name} key replaced.`,
  removed: (name: string) => `Saved ${name} key removed.`,
  failed: (name: string) => `Couldn’t update your ${name} key.`,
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
