import { invoke } from "@tauri-apps/api/core";
import { spokenLanguage } from "../../conversation/spokenLanguage";
import { rejectedKey } from "../../i18n/providerErrors";
import { cached, remember, remove, retain, saved, update } from "../../records/archive";
import { type Assessment, astra, type Call, type ReviewResult } from "../../records/call";
import { resolvePlayback } from "../speech/echo/resolve";
import { addUntranscribed, localMoments, measure } from "../speech/local";
import { windows } from "./coverage";
import { previous, publish } from "./replacement";
import { applyResult, begin, canReview, type Options, request } from "./requests";

type Job = { token?: string };
const running = new Map<string, Job>();

export function cancelReview(id: string) {
  const job = running.get(id);
  running.delete(id);
  const review = cached(id)?.review;
  if (review?.state === "pending") void update(id, { review: { ...review, state: "cancelled" } });
  if (job?.token) return invoke<void>("cancel_review", { jobId: job.token }).catch(() => {});
}

export function cancelReviewsUsing(access: "provider" | "audio" | "video") {
  let stopped = false;
  for (const id of running.keys()) {
    const review = cached(id)?.review;
    if (review?.state !== "pending") continue;
    if (access === "audio" && review.model !== astra) continue;
    if (access === "video" && !review.video) continue;
    void cancelReview(id);
    stopped = true;
  }
  return stopped;
}

export async function discard(id?: string) {
  const cancellations = [];
  for (const key of running.keys()) {
    if (!id || key === id || cached(key)?.parentId === id) cancellations.push(cancelReview(key));
  }
  await Promise.all(cancellations);
  await remove(id);
}

export function completeCall(input: Call, options?: Options) {
  const call = { ...input, turns: addUntranscribed(input) };
  remember({ ...call, ...localMoments(call) });
  return analyze(call.id, options);
}

function issue(error: unknown): NonNullable<Assessment["issue"]> {
  for (const code of ["auth", "limit", "stale", "media", "unsupported", "quota"] as const)
    if (error === `review_${code}`) return code;
  if (error === rejectedKey) return "rejected";
  if (typeof error === "string" && /unusable|usable review|unavailable for that/.test(error))
    return "invalid";
  return "unavailable";
}

export async function analyze(id: string, options?: Options) {
  const first = cached(id);
  if (!first || running.has(id)) return;
  const release = retain(id);
  const job: Job = {};
  running.set(id, job);
  const stopped = () => running.get(id) !== job || !cached(id);
  let review = options && canReview(first, options.model) ? begin(first, options) : undefined;
  let beforePublish: Call | undefined;
  try {
    if (review) {
      await update(id, { review, previousReview: previous(first, review) });
    }
    if (stopped()) return;
    const playback = await resolvePlayback(first, stopped);
    if (stopped()) return;
    const source = playback ? { ...first, ...playback } : first;
    const measured = source.measured.length ? source.measured : await measure(source, stopped);
    const current = cached(id);
    if (!current || stopped()) return;
    const local = { ...playback, measured, ...localMoments({ ...current, ...playback, measured }) };
    if (review && !canReview(source, review.model)) {
      await update(id, { ...local, review: undefined });
      return;
    }
    await update(id, local);
    const call = cached(id);
    if (!call || stopped() || !review || !options) return;
    const ranges = windows(call, review);
    if (!ranges.length) review = { ...review, issue: "media" };
    // A replacement can be resumed while the earlier review's language stays visible.
    const fallback = call.previousReview || call.languageEdited ? undefined : call.language;
    let spoken = review.checked.length
      ? spokenLanguage(review.detectedLanguage ?? fallback)
      : "Unknown";
    for (const range of ranges) {
      await saved(id);
      if (stopped()) return;
      job.token = crypto.randomUUID();
      const body = request(call, review, options.revision, job.token, range);
      let response: ReviewResult;
      try {
        response = await invoke<ReviewResult>("review_call", { request: body });
      } catch (error) {
        if (stopped()) return;
        if (error === "Review cancelled.") {
          await update(id, { review: { ...review, state: "cancelled" } });
          return;
        }
        options.reject?.(error, options.revision);
        const reason = issue(error);
        review = { ...review, issue: reason };
        if (reason !== "unavailable" && reason !== "media") break;
        continue;
      } finally {
        job.token = undefined;
      }
      if (stopped()) return;
      review = applyResult(call, review, range, response, body.complete);
      const language = spokenLanguage(response.language);
      if (language !== "Unknown") {
        spoken = spoken === "Unknown" || spoken === language ? language : "Mixed";
      }
      review = { ...review, detectedLanguage: spoken };
      const saveLanguage = !call.previousReview && !cached(id)?.languageEdited;
      await update(id, { review, ...(saveLanguage ? { language: spoken } : {}) });
    }
    if (stopped()) return;
    const state = !review.checked.length
      ? "failed"
      : review.issue ||
          review.missing.length ||
          call.status !== "complete" ||
          call.turns.some((t) => !t.text.trim()) ||
          !call.turns.some((t) => t.speaker === "partner") ||
          call.gaps.some((g) => g.track !== "camera")
        ? "partial"
        : "complete";
    const summary =
      state === "complete" ? {} : { goal: undefined, clarity: undefined, relevance: undefined };
    beforePublish = cached(id);
    if (beforePublish)
      await update(id, publish(beforePublish, { ...review, ...summary, state }, spoken));
  } catch {
    const current = cached(id);
    if (!current || stopped() || !review) return;
    const restore = beforePublish?.previousReview && {
      previousReview: beforePublish.previousReview,
      decisions: { ...beforePublish.decisions, ...current.decisions },
      language: current.languageEdited ? current.language : beforePublish.language,
    };
    void update(id, { ...restore, review: { ...review, state: "failed", issue: "save" } });
  } finally {
    if (running.get(id) === job) running.delete(id);
    release();
  }
}
