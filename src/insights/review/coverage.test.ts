import { expect, it } from "vitest";
import { conversation } from "../../../tests/fixtures/conversation";
import { astra, luna } from "../../records/call";
import { recover } from "../../records/recovery";
import {
  including,
  microphoneRanges,
  reconcileCoverage,
  resume,
  wholeCall,
  windows,
} from "./coverage";
import { requestScope } from "./requests";

function example() {
  const call = conversation();
  const review = call.review;
  if (!review) throw new Error("Missing review");
  return { call, review };
}

it("does not treat an unknown review version as verified", () => {
  const { call, review } = example();
  expect(wholeCall(call, { ...review, version: 99 })).toBe(false);
});

it("does not infer speech from a last caption just outside the final microphone buffer", () => {
  const { call, review } = example();
  call.turns.push({
    id: "last",
    speaker: "you",
    text: "Please.",
    startMs: 16999,
    endMs: 17000,
  });
  call.ranges.you = [[0, 16997]];
  expect(wholeCall(call, review)).toBe(false);
});

it("requires both speakers and nonblank text for either reviewer", () => {
  const { call, review } = example();
  for (const result of [review, { ...review, model: luna } as const]) {
    expect(wholeCall(call, result)).toBe(true);
    for (const speaker of ["you", "partner"]) {
      const turns = call.turns.filter((t) => t.speaker === speaker);
      expect(wholeCall({ ...call, turns }, result)).toBe(false);
    }
    const turns = call.turns.map((t, i) => (i ? t : { ...t, text: "   " }));
    expect(wholeCall({ ...call, turns }, result)).toBe(false);
  }
});

it("removes confirmed playback from old review coverage without trimming the recording", () => {
  const { call, review } = example();
  call.playbackMatches = [[7400, 8100]];
  call.measures.push({ kind: "overlap", startMs: 6500, endMs: 7000 });
  const expected = [
    [0, 7400],
    [8100, 17000],
  ];
  expect(microphoneRanges(call)).toEqual(expected);
  const reopened = recover(call);
  expect(reopened.ranges.you).toEqual([[0, 17000]]);
  expect(reopened.review?.audioRanges).toEqual(expected);
  expect(reopened.review?.audioMissing).toEqual([]);
  expect(wholeCall(reopened, reopened.review)).toBe(true);
  expect(review.audioRanges).toEqual([[0, 17000]]);
  review.audioMissing = [[7399, 8101]];
  const partial = recover(call).review;
  expect(partial?.state).toBe("partial");
  expect(partial?.audioMissing).toEqual([
    [7399, 7400],
    [8100, 8101],
  ]);
  expect(partial?.goal).toBeUndefined();
});

it("skips a playback-only window but leaves an unrecorded reply open", () => {
  const { call, review } = example();
  call.durationMs = 600_500;
  call.ranges.you = [[0, call.durationMs]];
  call.ranges.partner = [[0, 600_400]];
  call.playbackMatches = [[600_000, 600_500]];
  const pending = { ...review, checked: [], missing: call.ranges.you };
  expect(windows(call, pending)).toEqual([[0, 600_000]]);
  expect(including(call, pending, [0, 600_000])).toEqual([[0, 600_500]]);
  call.turns.push({ speaker: "you", text: "No.", id: "late", startMs: 600_050, endMs: 600_400 });
  expect(including(call, pending, [0, 600_000])).toEqual([[0, 600_000]]);
});

it("withholds Astra judgments without verified microphone evidence for every user turn", () => {
  const { call, review } = example();
  expect(wholeCall(call, { ...review, audioRanges: undefined })).toBe(false);
  expect(wholeCall(call, { ...review, model: luna, audioRanges: undefined })).toBe(true);
  expect(wholeCall(call, { ...review, audioRanges: [[0, 16999]] })).toBe(false);
  call.ranges.you = [[7000, 17000]];
  expect(wholeCall(call, { ...review, audioRanges: [[7000, 17000]] })).toBe(false);
});

it("ignores camera-only gaps and muted samples but a single missed millisecond counts", () => {
  const { call, review } = example();
  call.measures = [{ kind: "mute", startMs: 7000, endMs: 8000 }];
  call.gaps = [{ track: "camera", startMs: 10, endMs: 800, reason: "camera" }];
  review.audioRanges = [
    [0, 7000],
    [8000, 17000],
  ];
  expect(wholeCall(call, review)).toBe(true);
  expect(
    wholeCall(call, {
      ...review,
      checked: [
        [0, 8000],
        [8001, 17000],
      ],
    }),
  ).toBe(false);
  expect(wholeCall(call, { ...review, audioMissing: [[8000, 8001]] })).toBe(false);
  call.measures.push({ kind: "gap", startMs: 300, endMs: 400 });
  expect(wholeCall(call, review)).toBe(false);
});

it("checks the supplied review independently of a newer attempt", () => {
  const { call, review } = example();
  call.previousReview = review;
  call.review = { ...review, state: "pending" };
  expect(wholeCall(call, call.previousReview)).toBe(true);
  expect(wholeCall(call, call.review)).toBe(false);
  expect(wholeCall(call, undefined)).toBe(false);
  expect(wholeCall(call, { ...review, issue: "media" })).toBe(false);
  expect(wholeCall({ ...call, status: "partial" }, review)).toBe(false);
});

it("repairs inconsistent review intervals without dropping verified samples or retrying a mute", () => {
  const { call, review } = example();
  call.measures.push({ kind: "mute", startMs: 7000, endMs: 8000 });
  review.checked = [
    [0, 5000],
    [5500, 17000],
  ];
  review.missing = [[4000, 5400]];
  review.audioRanges = [
    [0, 3000],
    [3200, 17000],
  ];
  review.audioMissing = [
    [3100, 3300],
    [7200, 8200],
  ];
  const fixed = reconcileCoverage(call, review);
  expect(fixed.checked).toEqual([
    [0, 4000],
    [5500, 17000],
  ]);
  expect(fixed.missing).toEqual([[4000, 5500]]);
  expect(fixed.audioRanges).toEqual([
    [0, 3000],
    [3300, 4000],
    [5500, 7000],
    [8200, 17000],
  ]);
  expect(fixed.audioMissing).toEqual([
    [3000, 3300],
    [8000, 8200],
  ]);
  expect(resume(fixed, call.durationMs).missing).toEqual([
    [3000, 3300],
    [4000, 5500],
    [8000, 8200],
  ]);
  expect(reconcileCoverage(call, fixed)).toEqual(fixed);
  expect(review.missing).toEqual([[4000, 5400]]);
});

it("does not infer microphone coverage from legacy processing windows", () => {
  const { call, review } = example();
  call.ranges.you = [
    [1000, 7000],
    [9000, 15000],
  ];
  review.audioRanges = undefined;
  const fixed = reconcileCoverage(call, review);
  expect(fixed.audioMissing).toEqual(call.ranges.you);
  expect(fixed.checked).toEqual(review.checked);
  expect(wholeCall(call, fixed)).toBe(false);
  const text = reconcileCoverage(call, { ...review, model: luna });
  expect(text.audioMissing).toEqual([]);
  expect(wholeCall(call, text)).toBe(true);
});

it("preserves earlier audio observations after a transcript edit", () => {
  const { call, review } = example();
  review.state = "stale";
  review.checked = [];
  review.missing = [[0, call.durationMs]];
  expect(reconcileCoverage(call, review)).toEqual(review);
});

it("resumes a legacy audio review with no video flag instead of repeating the entire call", () => {
  const { call, review } = example();
  review.state = "partial";
  review.video = undefined;
  review.audioRanges = [
    [0, 6500],
    [7500, 17000],
  ];
  call.review = reconcileCoverage(call, review);
  expect(requestScope(call, { model: astra, language: "en", video: false })).toBe("resume");
  expect(call.review.audioMissing).toEqual([[6500, 7500]]);
});
