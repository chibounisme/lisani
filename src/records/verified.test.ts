import { expect, it } from "vitest";
import { conversation } from "../../tests/fixtures/conversation";
import { luna, type Outline } from "./call";
import { readSummary } from "./decode/outline";
import { recover } from "./recovery";
import { outline } from "./summary";

function sample() {
  const call = conversation();
  const review = call.review;
  if (!review) throw new Error("Missing review");
  return { call, review };
}

it("revalidates a saved review and never treats an unchecked microphone gap as heard", () => {
  const { call, review } = sample();
  review.audioRanges = [
    [0, 1200],
    [1300, 17000],
  ];
  const reopened = recover(call);
  expect(reopened.review).toMatchObject({
    state: "partial",
    audioMissing: [[1200, 1300]],
    checked: [[0, 17000]],
  });
  expect(reopened.review?.goal).toBeUndefined();
  for (const item of [call, reopened]) {
    const data = outline(item);
    expect(data.result?.state).toBe("partial");
    expect(data.goal).toBeUndefined();
    expect(data.clarityAt).toBeUndefined();
    expect(data.excerpts?.goal).toBeUndefined();
  }
});

it("keeps an earlier text review independent from an unfinished audio replacement", () => {
  const { call, review } = sample();
  call.previousReview = { ...review, model: luna, audioRanges: undefined };
  call.review = {
    ...review,
    language: "ar",
    state: "pending",
    checked: [],
    missing: [[0, call.durationMs]],
  };
  const reopened = recover(call);
  expect(reopened.review?.state).toBe("partial");
  expect(reopened.previousReview?.state).toBe("complete");
  expect(readSummary(outline(reopened))).toMatchObject({
    result: { model: luna, state: "complete" },
    goal: "yes",
    goalAt: 9000,
  });
});

it("finds omitted speech on either track when reopening an already reviewed call", () => {
  const { call } = sample();
  call.measures.push({ kind: "speech", startMs: 7600, endMs: 8100 });
  call.partnerSpeech = [[3400, 4500]];
  const reopened = recover(call);
  const blanks = reopened.turns.filter((t) => !t.text);
  expect(blanks).toMatchObject([
    { speaker: "partner", startMs: 3400, endMs: 4500 },
    { speaker: "you", startMs: 7600, endMs: 8100 },
  ]);
  expect(reopened.review?.state).toBe("partial");
  expect(reopened.review?.goal).toBeUndefined();
  expect(outline(reopened).clarity).toBeUndefined();
  expect(reopened.turns.filter((t) => t.text)).toEqual(call.turns);
  expect(recover(reopened).turns).toEqual(reopened.turns);
});

it("does not infer missing words or another speaker from a saved completion flag", () => {
  for (const remove of [true, false]) {
    const { call } = sample();
    call.turns = remove
      ? call.turns.filter((turn) => turn.speaker === "you")
      : call.turns.map((t, index) => (index === 0 ? { ...t, text: " " } : t));
    expect(recover(call).review?.state).toBe("partial");
    expect(outline(call).goal).toBeUndefined();
  }
});

it("keeps a chosen local cue as a bookmark when the underlying audio is gone", () => {
  const { call } = sample();
  call.moments = [
    { kind: "pause", id: "pause-11400-12200", turnId: "second", startMs: 11400, endMs: 12200 },
  ];
  call.decisions = { "pause-11400-12200": { state: "keep", difficulty: "yes" } };
  call.recoveredRanges = {
    ...call.ranges,
    you: [
      [0, 11000],
      [12500, 17000],
    ],
  };
  const reopened = recover(call);
  expect(reopened.moments.find((m) => m.id === "pause-11400-12200")?.kind).toBe("manual");
  expect(reopened.decisions).toEqual(call.decisions);
  expect(reopened.reflection).toBe(call.reflection);
  expect(outline(reopened).kept).toMatchObject({ atMs: 11400, kind: "manual" });
});

it("keeps chosen review markers without repeating a claim the recording cannot support", () => {
  const { call, review } = sample();
  const id = "first-repeat-1120-1700";
  call.decisions = { [id]: { state: "keep", difficulty: "yes" } };
  review.audioRanges = [[2000, call.durationMs]];
  const reopened = recover(call);
  expect(reopened.review?.findings.some((f) => f.kind === "repeat")).toBe(false);
  expect(reopened.moments.find((m) => m.id === id)).toEqual({
    id,
    kind: "manual",
    turnId: "first",
    startMs: 1120,
    endMs: 1700,
  });
  expect(outline(reopened).difficult).toMatchObject({ atMs: 1120, kind: "manual" });
  expect(recover(reopened).moments.filter((m) => m.id === id)).toHaveLength(1);
  expect(call.moments).toEqual([]);
});

it("never creates a bookmark from lost camera evidence and drops the decision after deletion", () => {
  const { call, review } = sample();
  const first = review.findings[0];
  if (!first) throw new Error("Missing finding");
  review.findings = [{ ...first, kind: "movement", movement: "jaw" }];
  const id = "first-movement-1120-1700";
  call.decisions = { [id]: { state: "keep" } };
  call.recoveredCameraMs = [];
  for (const trimmedTracks of [[], ["camera"]]) {
    const reopened = recover({ ...call, trimmedTracks });
    expect(reopened.moments.find((m) => m.id === id)).toBeUndefined();
    expect(outline(reopened).kept).toBeUndefined();
    if (trimmedTracks.length) expect(reopened.decisions[id]).toBeUndefined();
  }
});

it("does not carry a disputed or unsupported claim through a saved summary", () => {
  const { call, review } = sample();
  const claim = { turnId: "second", rating: "no", reason: "You did not settle a time." } as const;
  review.version = 1;
  review.goal = claim;
  call.decisions["verdict-clarity"] = { state: "dismiss" };
  expect(recover(call).review?.goal).toBeUndefined();
  const summary = outline(call);
  expect(summary.goal).toBeUndefined();
  expect(summary.clarity).toBeUndefined();
  expect(summary.excerpts?.goal).toBeUndefined();
});

it("carries a supported v2 goal into Stats only while its exact reply still exists", () => {
  const { call, review } = sample();
  const reply = call.turns.at(-1);
  if (!reply) throw new Error("Missing partner reply");
  reply.text = "I still need an exact time.";
  review.version = 2;
  review.goal = {
    turnId: "second",
    quote: "Friday morning",
    evidenceId: reply.id,
    evidenceQuote: reply.text,
    rating: "partly",
    reason: reply.text,
  };
  review.clarity = review.goal;
  const saved = readSummary(outline(recover(call)));
  expect(saved.result?.version).toBe(2);
  expect(saved.goal).toBe("partly");
  expect(saved.goalAt).toBe(9000);
  expect(saved.clarity).toBeUndefined();
  reply.text = "Friday it is.";
  expect(recover(call).review?.goal).toBeUndefined();
  expect(outline(call).goal).toBeUndefined();
});

it("links a judgment to its cited turn even when another turn overlaps the same instant", () => {
  const { call } = sample();
  call.turns.unshift({
    id: "nested",
    speaker: "you",
    text: "An earlier line.",
    startMs: 8900,
    endMs: 9050,
  });
  call.decisions["second-success-9000-11000"] = { state: "keep", difficulty: "yes" };
  const row = outline(call);
  expect(row.excerpts?.goal).toBe("Friday morning would be good for me.");
  expect(row.kept?.quote).toBe(row.excerpts?.goal);
  expect(row.difficult?.quote).toBe(row.excerpts?.goal);
});

it("leaves a bookmark unquoted when the caption is absent or ambiguous", () => {
  const { call } = sample();
  call.turns.push({ id: "missing-9350", speaker: "you", text: "", startMs: 9350, endMs: 9900 });
  call.decisions.saved = { state: "keep" };
  for (const turnId of ["missing-9350", "unavailable", undefined]) {
    call.moments = [{ id: "saved", kind: "manual", turnId, startMs: 9350, endMs: 9650 }];
    const { kept } = outline(call);
    expect(kept?.atMs).toBe(9350);
    expect(kept?.quote).toBeUndefined();
  }
});

it("admits only complete, anchored and locally verified ratings to the saved Stats projection", () => {
  const { call } = sample();
  const data = outline(call);
  if (!data.result) throw new Error("Missing result");
  const valid = readSummary(data);
  expect(valid.goal).toBe("yes");
  expect(valid.goalAt).toBe(9000);
  expect(valid.result?.verifiedDurationMs).toBe(call.durationMs);
  const invalid: Partial<Outline>[] = [
    { status: "partial" },
    { recoveredDurationMs: call.durationMs + 100 },
    { result: undefined },
    { result: { ...data.result, state: "pending" } },
    { result: { ...data.result, version: 10 } },
    { result: { ...data.result, verifiedDurationMs: undefined } },
    { result: { ...data.result, verifiedDurationMs: call.durationMs - 1 } },
    { goalAt: call.durationMs },
    { excerpts: { goal: " " } },
  ];
  for (const patch of invalid) {
    const row = readSummary({ ...data, ...patch, ease: "hard" });
    expect(row.goal).toBeUndefined();
    expect(row.goalAt).toBeUndefined();
    expect(row.excerpts?.goal).toBeUndefined();
    expect(row.ease).toBe("hard");
    expect(row.firstLine).toBe(data.firstLine);
  }
});

it("keeps supported reviewer versions separate when decoding summaries", () => {
  const { call } = sample();
  const data = outline(call);
  if (!data.result) throw new Error("Missing review");
  for (const version of [1, 2]) {
    const result = { ...data.result, version };
    const item = readSummary({ ...data, result });
    expect(item.result?.version).toBe(version);
    expect(item.goal).toBe("yes");
  }
});
