import { invoke } from "@tauri-apps/api/core";
import { explain } from "../desktop";
import { afterRepair } from "../practice/feedback";

export type Status = { storage: "none" | "session" | "keychain"; revision: number };
export const keyStatus = () => invoke<Status>("openai_status");

export function enterKey(remember: boolean) {
  return invoke<Status>("set_openai_key", { source: remember ? "save" : "session" });
}

export async function switchAccess(enabled: boolean, apply: (enabled: boolean) => void) {
  if (!enabled) await invoke("forget_openai_key", { saved: false });
  apply(enabled);
}

export function failure(error: unknown) {
  const message = explain(error);
  return /sk-\w|bearer\s/i.test(message)
    ? "Couldn’t complete that request. Check your OpenAI key."
    : message;
}

export const experiments = {
  opening: "Try starting with these words. Does the listener hear your main point sooner?",
  detail:
    "Try one concrete example here. Which detail would help a listener picture what you mean?",
  reference: "Try naming who or what you mean here. Could a new listener follow the reference?",
  nextStep: "Try saying who will do what next. What would you want the listener to do?",
  split: "Try saying this in two shorter sentences. Which version keeps the meaning you intended?",
};
export type Suggestion = { quote: string; focus: keyof typeof experiments };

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

export function matches(text: string, suggestion: unknown): suggestion is Suggestion {
  if (
    !suggestion ||
    typeof suggestion !== "object" ||
    Array.isArray(suggestion) ||
    !("quote" in suggestion) ||
    !("focus" in suggestion) ||
    Object.keys(suggestion).length !== 2 ||
    !Object.hasOwn(suggestion, "quote") ||
    !Object.hasOwn(suggestion, "focus")
  )
    return false;
  const { quote, focus } = suggestion;
  if (typeof quote !== "string" || typeof focus !== "string" || !Object.hasOwn(experiments, focus))
    return false;
  if (Array.from(quote).length > 120 || !/\p{L}/u.test(quote)) return false;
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
    conflictingActions(current)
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

export function coachingEstimate(text: string, task: string) {
  const inputBytes = new TextEncoder().encode(JSON.stringify({ task, answer: text })).length;
  const estimatedTokens = 400 + Math.ceil(inputBytes / 3);
  return (estimatedTokens * 0.1 + 256 * 0.5) / 1_000_000;
}
