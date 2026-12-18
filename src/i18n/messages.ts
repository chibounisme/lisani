import { format } from "./format";

export const pages = {
  today: "Today",
  practice: "Practice",
  progress: "Progress",
  usage: "Usage",
  settings: "Settings",
};

export const navigation = {
  main: "Main",
  newRehearsal: "New rehearsal",
  conversations: "AI conversations",
};

export const rehearsal = {
  question: "What do you want to say?",
  example: "Try “I need to ask my manager for one more day.”",
};

export const actions = {
  cancel: "Cancel",
  continue: "Continue",
  end: "End practice",
  finish: "Finish",
};

export const turnModes = {
  manual: "Take your time",
  natural: "Natural conversation",
  hold: "Hold to talk",
};

export const sharing = {
  voice: "OpenAI receives your scene and submitted recordings.",
  transcript:
    "OpenAI receives your scene and your approved transcript. Feedback resends the full dialogue. English only. Audio stays on this device.",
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
  label: "OpenAI API key",
  replaceLabel: "Replace OpenAI key",
  removeLabel: "Remove OpenAI key",
  removeTitle: "Remove the OpenAI key from Lisani?",
  removePartner: "You’ll need to add a key again for conversations with OpenAI.",
  localOnly: "Removing it here won’t affect other apps.",
  replaced: "OpenAI key replaced.",
  removed: "Saved OpenAI key removed.",
  failed: "Couldn’t update your OpenAI key.",
};

export function breathPace(count: number) {
  const seconds = format.count(count);
  return `${seconds}s in · ${seconds}s out`;
}

export const timing = {
  title: "Answer timing",
  measure: "Measure",
  current: "This answer",
  previous: "Previous",
  recording: "Recording",
  speech: "Speech",
  share: "Speech share",
  gaps: "Internal gaps",
  frequency: "Gaps per minute",
  pace: "Overall pace",
  missing: "Unavailable",
  seconds: (ms: number) => `${format.decimal(ms / 1000)} s`,
  paceValue: (wpm: number) => `${format.count(wpm)} wpm`,
  comparison: (language: string, followUp: boolean) =>
    followUp
      ? `Previous saved follow-up · ${language} ·`
      : `Previous saved first answer · ${language} ·`,
  personal: " · Your rehearsal topics may differ.",
  explanation: `Speech is estimated. Gaps last at least ${format.decimal(0.4)} seconds between speech. Rates include quiet time.`,
  paceHint: "Pace uses the English transcript.",
  loadError: "Couldn’t load saved answers for comparison.",
};
