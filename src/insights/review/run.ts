import { invoke } from "@tauri-apps/api/core";
import { spokenLanguage } from "../../conversation/spokenLanguage";
import { errorCode } from "../../i18n/errors";
import { cached, remember, remove, retain, saved, update } from "../../records/archive";
import { bookmarks } from "../../records/bookmarks";
import { type Assessment, astra, type Call, type ReviewResult } from "../../records/call";
import { resolvePlayback } from "../speech/echo/resolve";
import { addUntranscribed, localMoments, measure } from "../speech/local";
import { wholeCall, windows } from "./coverage";
import { previous, publish } from "./replacement";
import { applyResult, begin, canReview, type Options, request } from "./requests";

type Job = { token?: string; cancelled?: boolean };
const running = new Map<string, Job>();

export function cancelReview(id: string) {
  const job = running.get(id);
  if (job?.cancelled) return;
  if (job) job.cancelled = true;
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
    if (!id || key === id || cached(key)?.parentId === id) {
      cancellations.push(cancelReview(key));
      running.delete(key);
    }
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
  if (error === errorCode("rejectedKey")) return "rejected";
  if (error === "review_unusable" || error === "review_invalid") return "invalid";
  return "unavailable";
}

async function measureLocally(id: string, superseded: () => boolean) {
  while (!superseded()) {
    const call = cached(id);
    if (!call) return;
    const changed = () => superseded() || cached(id)?.turns !== call.turns;
    const playback = await resolvePlayback(call, changed);
    if (changed()) continue;
    const measured = await measure(playback ? { ...call, ...playback } : call, superseded);
    const current = cached(id);
    if (!current || superseded()) return;
    // A correction keeps the recording and timing, but can turn an echo candidate into a real line.
    if (playback && current.turns !== call.turns) continue;
    const source = { ...current, ...playback, measured };
    const local = { ...playback, measured, ...localMoments(source) };
    const review = current.review;
    if (review?.state === "pending" && !canReview(source, review.model))
      return update(id, { ...local, review: undefined });
    return update(id, local);
  }
}

export async function analyze(id: string, options?: Options) {
  const first = cached(id);
  const active = running.get(id);
  if (!first || (active && !active.cancelled)) return;
  const release = retain(id);
  const job: Job = {};
  running.set(id, job);
  // Stopping a paid review leaves on-device measurements running for this recording.
  const superseded = () => running.get(id) !== job || cached(id)?.createdMs !== first.createdMs;
  const stopped = () => job.cancelled || superseded();
  let review = options && canReview(first, options.model) ? begin(first, options) : undefined;
  let beforePublish: Call | undefined;
  try {
    if (review) {
      const previousReview = previous(first, review);
      const moments = bookmarks(
        first,
        first.previousReview ?? first.review,
        previousReview ?? review,
      );
      await update(id, { review, previousReview, moments });
    }
    await measureLocally(id, superseded);
    const call = cached(id);
    if (call?.review?.state !== "pending" || stopped() || !review || !options) return;
    const ranges = windows(call, review);
    if (!ranges.length) review = { ...review, issue: "media" };
    // A replacement can be resumed while the earlier review's language stays visible.
    const fallback = call.previousReview || call.languageEdited ? undefined : call.language;
    let spoken = review.checked.length
      ? spokenLanguage(review.detectedLanguage ?? fallback)
      : "Unknown";
    for (const [index, range] of ranges.entries()) {
      await saved(id);
      if (stopped()) return;
      job.token = crypto.randomUUID();
      const body = request(call, review, options.revision, job.token, range);
      let response: ReviewResult;
      try {
        response = await invoke<ReviewResult>("review_call", { request: body });
      } catch (error) {
        if (stopped()) return;
        if (error === "review_cancelled") {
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
      // Store the final window with its verdicts. A fully checked pending review cannot resume.
      if (index + 1 === ranges.length) break;
      const saveLanguage = !call.previousReview && !cached(id)?.languageEdited;
      await update(id, { review, ...(saveLanguage ? { language: spoken } : {}) });
    }
    if (stopped()) return;
    const state = !review.checked.length
      ? "failed"
      : wholeCall(call, { ...review, state: "complete" })
        ? "complete"
        : "partial";
    const summary =
      state === "complete" ? {} : { goal: undefined, clarity: undefined, relevance: undefined };
    beforePublish = cached(id);
    if (beforePublish) {
      const result = publish(beforePublish, { ...review, ...summary, state }, spoken);
      // A queued edit also saves the result. Only roll back if the latest write failed.
      await update(id, result)?.catch(() => saved(id));
    }
  } catch {
    const current = cached(id);
    if (!current || stopped() || !review) return;
    const restore = beforePublish?.previousReview && {
      previousReview: beforePublish.previousReview,
      decisions: { ...beforePublish.decisions, ...current.decisions },
      language: current.languageEdited ? current.language : beforePublish.language,
    };
    const prior = beforePublish?.review;
    const checkpoint =
      prior?.checked.length && !review.missing.length && !review.audioMissing?.length
        ? prior
        : review;
    void update(id, { ...restore, review: { ...checkpoint, state: "failed", issue: "save" } });
  } finally {
    if (running.get(id) === job) running.delete(id);
    release();
  }
}
