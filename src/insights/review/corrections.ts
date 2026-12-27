import { containsKey } from "../../conversation/api";
import { cached, update } from "../../records/archive";
import { bookmarks } from "../../records/bookmarks";
import type { Call, Turn } from "../../records/call";
import { localMoments } from "../speech/local";
import { cancelReview } from "./run";

export function validText(text: string) {
  return (
    !!text.trim() && text.length <= 12000 && !containsKey(text) && !/[^\P{Cc}\t\n\r]/u.test(text)
  );
}

export function corrected(call: Call, turn: Turn, wording: string): Call {
  const text = wording.trim();
  if (text === turn.text) return call;
  const original = turn.original ?? turn.text;
  const turns = call.turns.map((t) =>
    t.id === turn.id ? { ...t, text, original: text === original ? undefined : original } : t,
  );
  const review = call.previousReview ?? call.review;
  const after: Call = {
    ...call,
    previousReview: undefined,
    turns,
    language: call.languageEdited ? call.language : "Unknown",
    review: review && {
      ...review,
      state: "stale",
      issue: undefined,
      missing: [[0, call.durationMs]],
      checked: [],
      goal: undefined,
      clarity: undefined,
      relevance: undefined,
      findings: review.findings.filter(
        (f) =>
          f.turnId !== turn.id &&
          f.evidenceId !== turn.id &&
          !["wording", "clarity", "success"].includes(f.kind),
      ),
    },
  };
  after.moments = bookmarks(after, review, after.review);
  return { ...after, ...localMoments(after) };
}

export function correct(id: string, turn: Turn, text: string) {
  const call = cached(id);
  if (!call || text.trim() === turn.text) return;
  if (!call.turns.some((t) => t.id === turn.id && t.text === turn.text))
    throw new Error("Changed transcript");
  void cancelReview(id);
  return update(id, corrected(call, turn, text));
}
