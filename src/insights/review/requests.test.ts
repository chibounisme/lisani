import { expect, it } from "vitest";
import { conversation } from "../../../tests/fixtures/conversation";
import { astra, luna, type ReviewResult } from "../../records/call";
import { readRecord } from "../../records/decode/record";
import { applyResult, begin, canReview, request } from "./requests";

const options = { model: astra, language: "en", video: false } as const;
const day = {
  rating: "yes",
  turnId: "second",
  quote: "Friday morning",
  reason: "You proposed a day and time.",
  evidenceId: "agreed",
  evidenceQuote: "Friday it is.",
} as const;
const result: ReviewResult = {
  language: "English",
  complete: true,
  findings: [],
  goal: day,
  clarity: day,
  relevance: day,
  videoFrames: [],
  audioRanges: [[0, 17_000]],
};

it("upgrades a partial version one review without rebilling its checked interval", () => {
  const call = conversation();
  if (!call.review) throw new Error("Missing review");
  call.review = {
    ...call.review,
    state: "partial",
    video: false,
    checked: [[0, 16000]],
    missing: [[16000, 17000]],
    audioRanges: [[0, 16000]],
  };
  const review = begin(call, options);
  expect(review.version).toBe(2);
  expect(review.checked).toEqual([[0, 16000]]);
  expect(review.missing).toEqual([[16000, 17000]]);
  expect(review.findings).toHaveLength(2);
  expect(review.findings[1]?.evidenceQuote).toBe("Friday it is.");
  expect(review.goal).toBeUndefined();
  expect(call.review.version).toBe(1);
  expect(call.version).toBe(1);
  const stored = readRecord({ ...call, review }, call.id);
  expect(stored.damaged).toBe(false);
  expect(stored.call.review).toEqual(review);
});

it("keeps verified pause moments and omits internal pause markers", () => {
  const call = conversation();
  call.measures.push({ kind: "pause", startMs: 1200, endMs: 1300 });
  call.moments.push({ kind: "pause", id: "real", startMs: 11400, endMs: 12200 });
  const body = request(call, begin(call, options), 1, "job", [0, call.durationMs]);
  expect(body.measurements.filter((m) => m.kind === "pause")).toEqual([
    { kind: "pause", startMs: 11400, endMs: 12200 },
  ]);
});

it("keeps mixed speech separate from verified playback in requests and results", () => {
  const call = conversation();
  const overlap = { kind: "overlap" as const, startMs: 6500, endMs: 7000 };
  call.measures.push(overlap);
  call.playbackMatches = [[7400, 8100]];
  const review = begin(call, options);
  const body = request(call, review, 1, "job", [0, call.durationMs]);
  expect(body.measurements.filter((m) => m.kind === "overlap")).toEqual([overlap]);
  expect(body.turns).toEqual(call.turns);
  expect(body.complete).toBe(true);
  const checked = applyResult(call, review, [0, call.durationMs], result, true);
  expect(checked.audioRanges).toEqual([
    [0, 7400],
    [8100, 17000],
  ]);
  expect(checked.audioMissing).toEqual([]);
  expect(checked.goal).toEqual(day);
  call.playbackMatches = [[1000, 7000]];
  expect(request(call, review, 1, "job", [0, call.durationMs]).complete).toBe(false);
  call.playbackMatches = [[0, call.durationMs]];
  expect(canReview(call, astra)).toBe(false);
  expect(canReview(call, luna)).toBe(true);
});

it("withholds results when a reply has no microphone source or there is a saved gap", () => {
  for (const cause of ["gap", "missing"]) {
    const call = conversation();
    if (cause === "gap") call.measures.push({ kind: "gap", startMs: 1200, endMs: 1300 });
    else call.ranges.you = [[7000, 17000]];
    const review = begin(call, options);
    expect(request(call, review, 1, "job", [0, call.durationMs]).complete).toBe(false);
    const checked = applyResult(call, review, [0, call.durationMs], result, true);
    expect(checked.goal).toBeUndefined();
    expect(checked.clarity).toBeUndefined();
    expect(checked.relevance).toBeUndefined();
  }
});

it("does not start a text review for whitespace but keeps an audio review available", () => {
  const call = conversation();
  for (const turn of call.turns) if (turn.speaker === "you") turn.text = " \n ";
  expect(canReview(call, luna)).toBe(false);
  expect(canReview(call, astra)).toBe(true);
});
