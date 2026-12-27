import { invoke } from "@tauri-apps/api/core";
import { afterEach, expect, it, vi } from "vitest";
import { conversation } from "../../../tests/fixtures/conversation";
import { deferred } from "../../../tests/support/deferred";
import { cached, remember } from "../../records/archive";
import { astra, luna } from "../../records/call";
import { readRecord } from "../../records/decode/record";
import { recover, withoutTracks } from "../../records/recovery";
import { outline } from "../../records/summary";
import { corrected } from "./corrections";
import { analyze, cancelReview } from "./run";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const options = { model: luna, language: "ar", revision: 3, video: false } as const;
const proposed = {
  turnId: "second",
  quote: "Friday morning",
  rating: "yes",
  reason: "اقترحت صباح الجمعة.",
} as const;
const invokeMock = vi.mocked(invoke);
afterEach(() => vi.resetAllMocks());

function accepted() {
  const call = conversation();
  call.decisions["verdict-goal"] = { state: "dismiss" };
  remember(call);
  return call;
}
function needsTime() {
  const call = accepted();
  const reply = call.turns.at(-1);
  if (!reply) throw new Error("Missing reply");
  const evidenceQuote = "I still need an exact time.";
  reply.text = `Friday it is. ${evidenceQuote}`;
  return {
    call,
    rating: {
      turnId: "second",
      quote: "Friday morning",
      evidenceId: reply.id,
      evidenceQuote,
      rating: "partly",
      reason: evidenceQuote,
    },
  };
}
it.each(["review_quota", "review_unsupported", "review_cancelled", "review_auth"])(
  "keeps verified outcomes and personal choices after %s",
  async (error) => {
    const call = accepted();
    invokeMock.mockImplementation(async (name) => {
      if (name === "review_call") throw error;
    });
    await analyze(call.id, options);
    const copy = cached(call.id);
    if (!copy) throw new Error("Lost call");
    expect(copy.previousReview).toEqual(call.review);
    expect(copy.decisions).toEqual(call.decisions);
    expect(outline(copy).goal).toBeUndefined();
    expect(outline(copy).clarity).toBe("yes");
    const reopened = recover(readRecord(copy, call.id).call);
    expect(reopened.previousReview?.state).toBe("complete");
    expect(reopened.previousReview?.findings).toHaveLength(2);
    expect(outline(reopened).result?.model).toBe(call.review?.model);
  },
);

it("keeps the earlier review across closing, manual cancellation and late responses", async () => {
  const call = accepted();
  const pending = deferred<void>();
  const started = deferred<void>();
  invokeMock.mockImplementation(async (name) => {
    if (name === "review_call") {
      started.resolve();
      await pending.promise;
      return { ...call.review, language: "Arabic", complete: true };
    }
  });
  const task = analyze(call.id, options);
  await started.promise;
  const during = cached(call.id);
  if (!during) throw new Error("Lost call");
  expect(during.review?.state).toBe("pending");
  expect(during.previousReview?.state).toBe("complete");
  expect(recover(during).previousReview?.state).toBe("complete");
  await cancelReview(call.id);
  pending.resolve();
  await task;
  expect(cached(call.id)?.review?.state).toBe("cancelled");
  expect(cached(call.id)?.language).toBe("English");
  expect(cached(call.id)?.previousReview).toEqual(call.review);
});

it("replaces a prior review only with usable new evidence and never sends it", async () => {
  const { call, rating } = needsTime();
  invokeMock.mockImplementation(async (name, args) => {
    if (name === "review_call") {
      expect(JSON.stringify(args)).not.toMatch(
        /previousReview|You settled|Only on my device|verdict-goal/,
      );
      return {
        goal: rating,
        clarity: proposed,
        relevance: proposed,
        language: "English",
        findings: [],
        videoFrames: [],
        complete: true,
      };
    }
  });
  await analyze(call.id, options);
  const saved = cached(call.id);
  expect(saved?.previousReview).toBeUndefined();
  expect(saved?.review?.goal).toEqual(rating);
  expect(saved?.decisions).not.toHaveProperty("verdict-goal");
});

it("does not restore a claim invalidated by an edit or a camera deletion", () => {
  const call = accepted();
  const answer = call.turns[3];
  if (!call.review || !answer) throw new Error("Missing example");
  const pending = {
    ...call,
    previousReview: call.review,
    review: { ...call.review, state: "pending" as const },
  };
  const next = corrected(pending, answer, "Monday, please.");
  expect(next.previousReview).toBeUndefined();
  expect(next.review?.goal).toBeUndefined();
  expect(next.review?.state).toBe("stale");
  pending.previousReview.videoFrames = [1300, 1420, 1600];
  expect(withoutTracks(pending, new Set(["camera"])).previousReview?.videoFrames).toEqual([]);
});

it("keeps the accepted review and decisions if writing the replacement fails", async () => {
  const { call, rating } = needsTime();
  invokeMock.mockImplementation(async (name, args) => {
    if (name === "review_call") {
      return {
        goal: rating,
        clarity: proposed,
        relevance: proposed,
        language: "English",
        findings: [],
        videoFrames: [],
        complete: true,
      };
    }
    if (
      name === "archive_update" &&
      Reflect.get(args as object, "meta").review.state === "complete"
    )
      throw new Error("Disk full");
  });
  await analyze(call.id, options);
  const saved = cached(call.id);
  expect(saved?.review?.issue).toBe("save");
  expect(saved?.previousReview).toEqual(call.review);
  expect(saved?.language).toBe(call.language);
  expect(saved?.decisions).toEqual(call.decisions);
});

it.each([
  { language: "French", last: "Tunisian Arabic", expected: "Tunisian Arabic" },
  { language: "English", last: "English", expected: "Mixed" },
  { language: "aeb+fr", last: "Tunisian Arabic", expected: "aeb+fr" },
])(
  "resumes another model's language assessment separately from $language",
  async ({ language, last, expected }) => {
    const call = accepted();
    if (!call.review) throw new Error("Missing accepted review");
    call.durationMs = 601_000;
    call.ranges.you = [[0, call.durationMs]];
    call.review.model = luna;
    call.review.checked = [[0, call.durationMs]];
    call.review.audioRanges = [];
    call.language = language;
    call.languageEdited = language === "aeb+fr";
    const settings = { ...options, model: astra } as const;
    const requests: number[] = [];
    invokeMock.mockImplementation(async (name, args) => {
      if (name !== "review_call") return;
      const req = Reflect.get(args as object, "request");
      requests.push(req.startMs);
      expect(req).not.toHaveProperty("detectedLanguage");
      expect(req.language).toBe("ar");
      if (requests.length === 2) throw "review_quota";
      return {
        ...call.review,
        complete: req.complete,
        goal: proposed,
        clarity: proposed,
        relevance: proposed,
        language: req.startMs ? last : "Tunisian Arabic",
        audioRanges: [[req.startMs, req.endMs]],
      };
    });
    await analyze(call.id, settings);
    const record = readRecord(structuredClone(cached(call.id) ?? call), call.id);
    expect(record.damaged).toBe(false);
    const reopened = recover(record.call);
    expect(reopened.language).toBe(language);
    expect(reopened.review?.detectedLanguage).toBe("Tunisian Arabic");
    expect(reopened.review?.state).toBe("partial");
    expect(reopened.previousReview?.state).toBe("complete");
    remember(reopened);
    await analyze(call.id, settings);
    expect(requests).toEqual([0, 600_000, 600_000]);
    const saved = cached(call.id);
    expect(saved?.review?.state).toBe("complete");
    expect(saved?.review?.goal).toEqual(proposed);
    expect(saved?.previousReview).toBeUndefined();
    expect(saved?.language).toBe(expected);
  },
);
