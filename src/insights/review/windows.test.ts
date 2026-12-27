import { expect, it } from "vitest";
import { astra, blankCall, type Call, type Finding, type ReviewResult } from "../../records/call";
import { windows } from "./coverage";
import { applyResult, begin } from "./requests";

const choice = { model: astra, language: "en", video: false } as const;
const answer = {
  rating: "yes",
  turnId: "day",
  quote: "Thursday morning",
  reason: "You gave a day and time.",
} as const;
const call: Call = {
  ...blankCall({ title: "", scene: { situation: "Move my appointment", listener: "Host" } }),
  durationMs: 602_000,
  status: "complete",
  ranges: { you: [[0, 602_000]], partner: [[0, 602_000]], camera: [] },
  measures: [{ kind: "speech", startMs: 599_000, endMs: 600_600 }],
  turns: [
    {
      speaker: "you",
      id: "day",
      text: "Thursday morning",
      startMs: 599_000,
      endMs: 600_600,
      fragments: [
        { text: "Thursday ", startMs: 599_000, endMs: 599_900 },
        { text: "morning", startMs: 600_000, endMs: 600_600 },
      ],
    },
    { speaker: "partner", id: "response", text: "Booked.", startMs: 601_000, endMs: 602_000 },
  ],
};
const success: Finding = {
  kind: "success",
  turnId: "day",
  quote: "Thursday morning",
  evidenceId: "response",
  evidenceQuote: "Booked.",
  startMs: 599_000,
  endMs: 600_000,
  explanation: answer.reason,
  suggestion: "",
};
const result: ReviewResult = {
  language: "English",
  videoFrames: [],
  findings: [],
  complete: true,
  goal: answer,
  clarity: answer,
  relevance: answer,
  audioRanges: [[0, 602_000]],
};

it("shows one annotation for the same quoted phrase across windows and keeps distinct sounds", () => {
  const first = {
    ...success,
    kind: "restart" as const,
    evidenceId: "",
    evidenceQuote: "",
    explanation: "",
  };
  const later = { ...success, startMs: 600_000, endMs: 600_600 };
  const last = { ...first, startMs: 600_000, endMs: 600_600 };
  const part = applyResult(
    call,
    begin(call, choice),
    [0, 600_000],
    { ...result, findings: [success, first] },
    false,
  );
  const final = applyResult(
    call,
    part,
    [600_000, 602_000],
    { ...result, findings: [later, last] },
    true,
  );
  expect(final.findings).toEqual([success, first, last]);
  expect(final.checked).toEqual([[0, 602_000]]);
  expect(final.goal).toEqual(answer);
});

it("retains the original text marker and its time when a missing audio interval is retried", () => {
  const missing = [599_100, 599_900] as const;
  const prior = { ...success, quote: "Thursday", endMs: 599_900 };
  const part = applyResult(
    call,
    begin(call, choice),
    [0, 600_000],
    {
      ...result,
      findings: [prior],
      audioRanges: [
        [0, missing[0]],
        [missing[1], 600_000],
      ],
    },
    false,
  );
  const resume = begin({ ...call, review: { ...part, state: "partial" } }, choice);
  expect(windows(call, resume)).toEqual([missing, [600_000, 602_000]]);
  const retried = applyResult(
    call,
    resume,
    [...missing],
    { ...result, findings: [{ ...prior, startMs: missing[0] }] },
    false,
  );
  expect(retried.findings).toEqual([prior]);
  expect(retried.audioMissing).toEqual([]);
});
