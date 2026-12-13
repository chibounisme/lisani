import { invoke } from "@tauri-apps/api/core";
import { explain } from "../desktop";
import { afterRepair } from "../practice/feedback";

export type Status = { storage: "none" | "session" | "keychain"; revision: number };
export const keyStatus = () => invoke<Status>("openai_status");

export function enterKey(remember: boolean) {
  return invoke<Status>("set_openai_key", { source: remember ? "save" : "session" });
}

export function failure(error: unknown) {
  const message = explain(error);
  return /sk-\w|bearer\s/i.test(message)
    ? "Couldn’t complete that request. Check your OpenAI key."
    : message;
}

export const goals = {
  auto: "Choose for me",
  clarity: "Clarity",
  wording: "Wording and grammar",
  pacing: "Pacing",
};
export type Goal = keyof typeof goals;
const labels = {
  opening: "Opening",
  detail: "Specifics",
  reference: "Clarity",
  nextStep: "Next step",
  split: "Phrasing",
  grammar: "Grammar",
  pacing: "Pacing",
};
export const focusLabel = (advice: Suggestion) => labels[advice.focus];
export type Suggestion = {
  quote: string;
  focus: keyof typeof labels;
  insight: string;
  retry: string;
  moment: "gap" | null;
};

function useful(line: unknown, pacing: boolean) {
  if (typeof line !== "string" || Array.from(line).length > 220) return false;
  const count = line.split(/\s+/u).length;
  return (
    line.trim() === line &&
    count >= 3 &&
    count <= 30 &&
    safe(line) &&
    !/\p{N}|\b(?:diagnos\w*|anxi\w*|nervous\w*|panic\w*|disorder\w*|medical|therap\w*|symptoms?|confiden\w*|breath\w*|inhale|exhale|pitch|volume|intonation|pronunciation|accent|you sound\w*|your (?:voice|delivery)|rushed|spoke|sounded|monotone|quickly|slowly|too (?:fast|slow)|loud\w*|quiet\w*)\b/iu.test(
      line,
    ) &&
    (pacing || !/\b(?:gaps?|pauses?|pace|pacing|silence|speed)\b/iu.test(line))
  );
}

function safe(line: string) {
  return !/[\p{Cc}\p{Cf}\u2028\u2029<>\x60[\]]|:\/\/|\b(?:[a-z0-9.-]+\.[a-z]{2,}\b|sk-[a-z0-9_-]{8,}|bearer\s|api\s*key|password)/iu.test(
    line,
  );
}

const leadsWithPoint =
  /^(?:(?:I|we)\s+(?:recommend|suggest|propose|request|should|need)|(?:my|our)\s+(?:decision|recommendation|proposal)|please|let['’]s)\b/i;

function conflictingActions(text: string) {
  const actions = new Map<string, boolean>();
  const modal =
    /\b(?:(cannot|can['’]t|won['’]t|(?:could|should|would|must)n['’]t|(?:can|could|will|would|should|must)\s+not)|can|could|will|would|should|must)\s+([a-z]+)\b/gi;
  for (const [, negative, verb] of text.toLowerCase().matchAll(modal)) {
    if (!verb) continue;
    if (actions.has(verb) && actions.get(verb) !== Boolean(negative)) return true;
    actions.set(verb, Boolean(negative));
  }
  return false;
}

export function matches(
  text: string,
  suggestion: unknown,
  goal: Goal = "auto",
  gap = false,
): suggestion is Suggestion {
  if (
    !suggestion ||
    typeof suggestion !== "object" ||
    Array.isArray(suggestion) ||
    Object.keys(suggestion).length !== 5 ||
    Object.getPrototypeOf(suggestion) !== Object.prototype ||
    !("quote" in suggestion) ||
    !("focus" in suggestion) ||
    !("insight" in suggestion) ||
    !("retry" in suggestion) ||
    !("moment" in suggestion)
  )
    return false;
  const { quote, focus, insight, retry, moment } = suggestion;
  const pacing = focus === "pacing";
  if (
    typeof quote !== "string" ||
    typeof focus !== "string" ||
    !Object.hasOwn(labels, focus) ||
    !safe(quote) ||
    Array.from(quote).length > 240 ||
    !/\p{L}/u.test(quote) ||
    !useful(insight, pacing) ||
    !useful(retry, pacing) ||
    insight === retry
  )
    return false;
  if (pacing ? !gap || moment !== "gap" : moment !== null) return false;
  if (goal === "wording" && !["grammar", "split", "reference"].includes(focus)) return false;
  if (goal === "clarity" && (pacing || focus === "grammar")) return false;
  if (goal === "pacing" && !pacing) return false;
  const current = afterRepair(text);
  const sentences = current.match(/[\s\S]+?(?:[.!?…]+(?:\s+|$)|$)/gu) ?? [];
  const index = sentences.findIndex((sentence) => {
    const original = sentence.trim();
    return original === quote || original === `${quote}.`;
  });
  if (index < 0 || quote.split(/\s+/u).length < 2) return false;
  if (
    /(?:^|[.!?…]\s*)(?:no\s*[,!.…]|correction\b|scratch that\b|on second thought\b)/i.test(
      sentences.slice(index + 1).join(""),
    ) ||
    conflictingActions(`${current}\n${insight}\n${retry}`)
  )
    return false;
  if (focus !== "opening") return true;
  return (
    index > 0 &&
    quote.split(/\s+/u).length >= 3 &&
    !/[?…]$/u.test(quote) &&
    !leadsWithPoint.test(current)
  );
}

export function coachingEstimate(text: string, task: string, timing?: unknown) {
  const inputBytes = new TextEncoder().encode(
    JSON.stringify({ task, answer: text, timing }),
  ).length;
  const estimatedTokens = 800 + Math.ceil(inputBytes / 3);
  return (estimatedTokens * 0.1 + 448 * 0.5) / 1_000_000;
}
