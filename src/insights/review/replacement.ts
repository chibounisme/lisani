import { bookmarks } from "../../records/bookmarks";
import type { Assessment, Call } from "../../records/call";

function informative(review: Assessment) {
  return !!(review.findings.length || review.goal || review.clarity || review.relevance);
}

// Keep an accepted review until a replacement can stand on its own. The current
// attempt still owns the ranges, cancellation token and any subsequent retry.
export function previous(call: Call, next: Assessment) {
  if (call.previousReview) return call.previousReview;
  const prior = call.review;
  if (!prior || next.checked.length || !informative(prior)) return;
  if (prior.state === "complete" || prior.state === "partial") return prior;
}

export function publish(call: Call, result: Assessment, language: string): Partial<Call> {
  const prior = call.previousReview;
  if (prior) {
    if (result.state !== "complete" && (prior.state === "complete" || !informative(result)))
      return { review: result };
    if (!informative(result)) {
      return { review: { ...result, state: "failed", issue: "invalid" } };
    }
  }
  const decisions = { ...call.decisions };
  for (const key of ["goal", "clarity", "relevance"] as const) {
    const before = prior?.[key];
    const after = result[key];
    if (
      !before ||
      before.rating !== after?.rating ||
      before.turnId !== after.turnId ||
      before.reason !== after.reason ||
      before.quote !== after.quote ||
      before.evidenceId !== after.evidenceId ||
      before.evidenceQuote !== after.evidenceQuote
    )
      delete decisions[`verdict-${key}`];
  }
  return {
    previousReview: undefined,
    moments: bookmarks(call, prior ?? call.review, result),
    review: result,
    decisions,
    ...(!call.languageEdited && result.checked.length ? { language } : {}),
  };
}
