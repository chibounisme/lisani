import type { request } from "../../src/insights/review/requests";
import type { Call, Finding, Range, ReviewResult, Verdict } from "../../src/records/call";
import type { UsageRecord } from "../../src/usage/totals";
import type { Options } from "../support/desktop";

type Args = Record<string, unknown>;
type Request = ReturnType<typeof request>;

declare global {
  interface Window {
    archiveNative: (command: string, args: Args) => Promise<unknown>;
    archive: (command: string, args?: Args) => Promise<unknown> | undefined;
  }
}

export function reviewBridge(options: Options) {
  const store = sessionStorage;
  const jobs = new Map<string, { id: string; video: boolean; cancel: () => void }>();
  const cancelled = new Set<string>();
  function cancel(jobId: string) {
    cancelled.add(jobId);
    store.setItem("cancelledReview", jobId);
    jobs.get(jobId)?.cancel();
  }

  function usage(req: Request) {
    const rows = (): UsageRecord[] => JSON.parse(localStorage.getItem("usage") ?? "[]");
    const list = rows();
    const id = Math.max(Number(store.getItem("lastUsageId")), ...list.map((row) => row.id)) + 1;
    store.setItem("lastUsageId", String(id));
    const sessionId = list.find((row) => row.kind === "live" && row.id === req.usageId)?.id ?? id;
    const row: UsageRecord = {
      id,
      sessionId,
      createdMs: Date.now(),
      model: req.model,
      kind: "review",
      durationMs: 0,
      tokens: null,
      costUsd: null,
    };
    localStorage.setItem("usage", JSON.stringify([row, ...list]));
    window.features.notify("usage-changed");
    return () => {
      const updated = rows();
      const current = updated.find(
        (r) => r.id === id && r.createdMs === row.createdMs && r.kind === "review",
      );
      if (!current) return;
      current.tokens = {
        input: 3200,
        output: 500,
        cached: 0,
        cacheWrite: 0,
        audioInput: 0,
        audioOutput: 0,
      };
      current.costUsd = req.model === "gpt-6.3-astra" ? 0.0456 : 0.00057;
      localStorage.setItem("usage", JSON.stringify(updated));
      window.features.notify("usage-changed");
    };
  }

  function report(req: Request, call: Call): ReviewResult {
    const ar = req.language === "ar";
    const user = req.turns.filter((t) => t.speaker === "you" && t.text.trim());
    const text = user.map((t) => t.text).join(" ");
    const mixed = /\p{Script=Arabic}/u.test(text) && /[a-z]/i.test(text);
    const language =
      store.getItem("spokenLanguage") ??
      (mixed ? "Mixed" : /\p{Script=Arabic}/u.test(text) ? "Arabic" : text ? "English" : "Unknown");
    let audioRanges: Range[] = [];
    if (req.model === "gpt-6.3-astra") {
      for (const [a, b] of call.recoveredRanges?.you ?? []) {
        const start = Math.max(a, req.startMs),
          end = Math.min(b, req.endMs);
        if (start < end) audioRanges.push([start, end]);
      }
      for (const { kind, startMs, endMs } of req.measurements) {
        if (kind !== "mute" && kind !== "gap") continue;
        audioRanges = audioRanges.flatMap(([a, b]): Range[] => {
          if (b <= startMs || a >= endMs) return [[a, b]];
          const kept: Range[] = [];
          if (a < startMs) kept.push([a, startMs]);
          if (b > endMs) kept.push([endMs, b]);
          return kept;
        });
      }
    }
    const canRate =
      req.complete &&
      user.length > 0 &&
      call.status === "complete" &&
      !call.gaps.some((g) => g.track !== "camera") &&
      req.turns.every((t) => !!t.text.trim()) &&
      req.turns.some((t) => t.speaker === "partner");
    const cited =
      store.getItem("reviewNoEvidence") === "yes" ? [] : user.filter((t) => t.text.length <= 240);
    function proof(turn: Request["turns"][number]) {
      const reply = req.turns[req.turns.indexOf(turn) + 1];
      const source =
        reply?.speaker === "partner" &&
        reply.startMs >= turn.endMs &&
        reply.text.trim() &&
        reply.text.length <= 240
          ? reply
          : undefined;
      return {
        turnId: turn.id,
        quote: turn.text.trim(),
        evidenceId: source?.id ?? "",
        evidenceQuote: source?.text.trim() ?? "",
      };
    }
    const verdict = (reason: string): Verdict =>
      canRate && cited[0]
        ? { ...proof(cited[0]), rating: "yes", reason }
        : { rating: "insufficient", reason: "", turnId: "" };
    const findings: Finding[] = [];
    for (const turn of cited) {
      const startMs = Math.max(req.startMs, turn.startMs);
      const endMs = Math.min(req.endMs, turn.endMs);
      if (startMs >= endMs) continue;
      findings.push({
        ...proof(turn),
        startMs,
        endMs,
        kind: "success",
        suggestion: "",
        explanation: ar ? "عبّرت عن اختيارك بوضوح." : "You stated your choice clearly.",
      });
      if (findings.length >= 10) break;
    }
    const videoFrames = req.video
      ? (call.recoveredCameraMs ?? [])
          .filter((ms) => ms >= req.startMs && ms < req.endMs)
          .slice(0, 96)
      : [];
    return {
      language,
      complete: canRate,
      audioRanges,
      findings,
      videoFrames,
      goal: verdict(ar ? "حدّدت ما تريد." : "You made your request clear."),
      clarity: verdict(ar ? "كان اختيارك واضحًا." : "Your choice was clear."),
      relevance: verdict(ar ? "أجبت عن السؤال مباشرةً." : "You addressed the question directly."),
    };
  }

  async function review(req: Request) {
    const { jobId, callId, model, video, startMs, endMs } = req;
    const call = (await window.archiveNative("archive_open", { id: callId })) as Call;
    if (cancelled.has(jobId)) throw "review_cancelled";
    if (
      !req.confirmed ||
      req.revision !== window.openaiRevision() ||
      call.review?.state !== "pending" ||
      call.review.model !== model ||
      !["gpt-6.3-astra", "gpt-6-luna"].includes(model) ||
      (video &&
        (!call.review.video || !call.reviewVideo || !call.video || model !== "gpt-6.3-astra")) ||
      startMs < 0 ||
      startMs >= endMs ||
      endMs > call.durationMs ||
      (model === "gpt-6.3-astra" && endMs - startMs > 600000) ||
      call.turns.length !== req.turns.length ||
      req.turns.some((t, i) => t.id !== call.turns[i]?.id || t.text !== call.turns[i]?.text) ||
      /"(reflection|decisions|original|notes|key|data|takes|audio)"\s*:/.test(JSON.stringify(req))
    )
      throw "review_invalid";
    const matches = (name: string) => ["yes", String(startMs)].includes(store.getItem(name) ?? "");
    const requests: Request[] = JSON.parse(store.getItem("reviewRequests") ?? "[]");
    store.setItem("reviewRequests", JSON.stringify([...requests, req]));
    store.setItem("reviewRequest", JSON.stringify(req));
    store.setItem("reviewState", "waiting");
    const finish = usage(req);
    try {
      if (matches("reviewDelay")) {
        await new Promise<void>((resolve, reject) => {
          const check = window.setInterval(() => {
            if (req.revision !== window.openaiRevision()) cancel(jobId);
          }, 100);
          function resume() {
            window.clearInterval(check);
            resolve();
          }
          jobs.set(jobId, {
            id: callId,
            video,
            cancel() {
              window.clearInterval(check);
              window.removeEventListener("review-continue", resume);
              reject("review_cancelled");
            },
          });
          window.addEventListener("review-continue", resume, { once: true });
        });
      }
      if (cancelled.has(jobId) || req.revision !== window.openaiRevision())
        throw "review_cancelled";
      for (const issue of ["quota", "limit", "unsupported", "stale", "auth", "media"])
        if (matches(`review_${issue}`)) throw `review_${issue}`;
      if (matches("reviewFailure")) throw "review_unavailable";
      if (matches("reviewRejected")) throw "error.rejectedKey";
      finish();
      if (matches("reviewInvalid")) throw "review_unusable";
      store.setItem("reviewState", "done");
      return report(req, call);
    } catch (error) {
      store.setItem("reviewState", error === "review_cancelled" ? "cancelled" : "failed");
      throw error;
    } finally {
      jobs.delete(jobId);
    }
  }

  async function invoke(command: string, args: Args) {
    store.setItem(command, String(Number(store.getItem(command)) + 1));
    if (command === "review_call") return review(args.request as Request);
    if (command === "cancel_review") return cancel(String(args.jobId));
    if (
      (options.saveError && ["archive_create", "archive_update"].includes(command)) ||
      store.getItem("archiveFailure") === command ||
      (command === "measure_span" && store.getItem("measureFailure") === "yes")
    )
      throw command === "measure_span" ? "error.timing" : "error.history";
    const result = await window.archiveNative(command, args);
    if (["archive_remove", "archive_clear", "archive_trim"].includes(command)) {
      for (const [jobId, { id, video }] of jobs) {
        if (
          command === "archive_clear" ||
          (command === "archive_trim" && id === args.id && args.track === "camera" && video) ||
          (command === "archive_remove" &&
            !(await window.archiveNative("archive_open", { id }).catch(() => false)))
        )
          cancel(jobId);
      }
    }
    return result;
  }
  window.archive = (command, args = {}) =>
    command.startsWith("archive_") ||
    ["measure_span", "review_call", "cancel_review"].includes(command)
      ? invoke(command, args)
      : undefined;
}
