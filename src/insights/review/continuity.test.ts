import { expect, it } from "vitest";
import {
  astra,
  blankCall,
  type Call,
  luna,
  type Range,
  type ReviewResult,
} from "../../records/call";
import { readRecord } from "../../records/decode/record";
import { recover } from "../../records/recovery";
import { outline } from "../../records/summary";
import { windows } from "./coverage";
import { applyResult, begin, request } from "./requests";

const options = { model: astra, language: "en", video: true } as const;
const answer = {
  rating: "yes",
  turnId: "last",
  quote: "Friday morning",
  evidenceId: "confirmation",
  evidenceQuote: "Friday it is.",
  reason: "You agreed on a day.",
} as const;

function longCall(durationMs: number) {
  const call: Call = {
    ...blankCall({ title: "", scene: { situation: "Book a visit", listener: "Receptionist" } }),
    durationMs,
    status: "complete",
    video: true,
    reviewVideo: true,
    ranges: { you: [[0, durationMs]], partner: [[0, durationMs]], camera: [[0, 900]] },
    reflection: "This should stay private.",
  };
  for (let i = 0; i * 5000 < durationMs - 10000; i++) {
    const startMs = i * 5000;
    call.turns.push({
      id: `turn-${i}`,
      speaker: i % 2 ? "you" : "partner",
      text: i % 2 ? "غدوة، si possible." : "When would be good?",
      startMs,
      endMs: startMs + 3400,
    });
  }
  call.turns.push(
    {
      id: "last",
      speaker: "you",
      text: answer.quote,
      startMs: durationMs - 5000,
      endMs: durationMs - 3000,
    },
    {
      id: "confirmation",
      speaker: "partner",
      text: answer.evidenceQuote,
      startMs: durationMs - 2600,
      endMs: durationMs,
    },
  );
  return call;
}

function result(range: Range, complete: boolean): ReviewResult {
  return {
    language: "Mixed",
    complete,
    findings: [],
    videoFrames: [],
    audioRanges: [range],
    goal: answer,
    clarity: answer,
    relevance: answer,
  };
}

it.each([599999, 600000, 600001, 1200001, 3600000, 6000005])(
  "retains every turn and withholds outcomes until all %i ms have been reviewed",
  (durationMs) => {
    const call = longCall(durationMs);
    let review = begin(call, options);
    const parts = windows(call, review);
    expect(parts.length).toBe(Math.ceil(durationMs / 600000));
    for (const range of parts) {
      const final = range[1] === durationMs;
      const body = request(call, review, 1, "job", range);
      expect(body.complete).toBe(final);
      expect(body.video).toBe(range[0] === 0);
      expect(body.turns).toEqual(call.turns);
      expect(body).not.toHaveProperty("reflection");
      review = applyResult(call, review, range, result(range, final), body.complete);
      expect(review.goal).toEqual(final ? answer : undefined);
    }
    const saved = { ...call, review: { ...review, state: "complete" as const } };
    const stored = readRecord(JSON.parse(JSON.stringify(saved)), call.id);
    expect(stored.damaged).toBe(false);
    const reopened = recover(stored.call);
    expect(reopened.turns).toEqual(call.turns);
    expect(reopened.review?.audioRanges).toEqual([[0, durationMs]]);
    expect(outline(reopened)).toMatchObject({
      goal: "yes",
      clarity: "yes",
      excerpts: { goal: answer.quote },
      goalAt: durationMs - 5000,
    });
  },
);

it("repairs only a missing middle interval without repeating video or dropping the ending", () => {
  const call = longCall(3600000);
  let review = begin(call, options);
  const gap: Range = [1200000, 1800000];
  for (const range of windows(call, review)) {
    if (range[0] === gap[0]) continue;
    const body = request(call, review, 1, "job", range);
    expect(body.complete).toBe(false);
    review = applyResult(call, review, range, result(range, false), body.complete);
  }
  const saved = recover({ ...call, review: { ...review, state: "partial" } });
  expect(outline(saved).goal).toBeUndefined();
  const retry = begin(saved, options);
  expect(windows(saved, retry)).toEqual([gap]);
  const body = request(saved, retry, 1, "job", gap);
  expect(body.complete).toBe(true);
  expect(body.video).toBe(false);
  expect(body.turns).toEqual(call.turns);
  const complete = applyResult(saved, retry, gap, result(gap, true), body.complete);
  expect(complete.audioRanges).toEqual([[0, call.durationMs]]);
  expect(complete.goal).toEqual(answer);
  const text = begin(saved, { ...options, model: luna });
  expect(windows(saved, text)).toEqual([[0, call.durationMs]]);
  expect(text.video).toBe(false);
  expect(text.audioRanges).toEqual([]);
});
