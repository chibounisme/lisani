import { expect, test } from "vitest";
import type { Answer } from "../practice/useAnswers";
import { parseReview } from "./analysis";
import { checkpoints, phrases } from "./checkpoints";

const before = { startMs: 200, endMs: 1200, text: "Could we do" };
const after = { startMs: 2080, endMs: 3000, text: "Thursday instead?" };
const gap = { startMs: 1200, endMs: 2060 };
const frames = [1260, 1460, 1660, 1860, 2100, 2300, 2500].map((atMs) => ({
  atMs,
  jpeg: "fixture",
}));
const answer: Answer = {
  take: { id: 1, waveform: [], durationMs: 3400, interrupted: false },
  delivery: {
    signal: "usable",
    speechMs: 1940,
    spanMs: 2800,
    gaps: [gap],
    pitchChange: null,
    pitchHz: null,
    ending: null,
  },
  pending: false,
  text: "Could we do Thursday instead?",
  segments: [before, after],
  frames,
};
const report =
  "Review one. Clarity yes answer one. The day was clear. Relevance yes answer one. The response addressed the date. Goal insufficient answer zero. No specific outcome was set. Next. Try offering a specific time.";
function markers(extra: string, source = answer) {
  const review = parseReview([report, extra, "End review."].join(" "), 1);
  expect(review?.assessment.goal.evidence).toEqual([]);
  return checkpoints(source, review?.observations);
}

test("ordinary pause and available camera frames alone leave the gap neutral", () => {
  expect(markers("")).toEqual([{ kind: "pause", ...gap }]);
  expect(markers("Marker Block answer one at Thursday instead.")).toEqual([
    { kind: "block", ...gap },
  ]);
  expect(markers("Marker Visual answer one at Thursday instead.")).toEqual([
    { kind: "visual", ...gap },
  ]);
});

test("a visual observation must align with a unique anchor and continuous local evidence", () => {
  const cue = "Marker Visual answer one at Thursday.";
  for (const missing of [
    undefined,
    frames.slice(0, 2),
    frames.filter((f) => f.atMs !== 1460 && f.atMs !== 1660),
  ]) {
    expect(markers(cue, { ...answer, frames: missing })).toEqual([{ kind: "pause", ...gap }]);
  }
  for (const phrase of ["day", "Friday", "Could we do"]) {
    expect(markers(`Marker Visual answer one at ${phrase}.`)).toEqual([{ kind: "pause", ...gap }]);
  }
  expect(markers(cue, { ...answer, segments: [{ ...before, text: "Thursday?" }, after] })).toEqual([
    { kind: "pause", ...gap },
  ]);
  expect(markers(cue, { ...answer, segments: [before, { ...after, startMs: 2700 }] })).toEqual([
    { kind: "pause", ...gap },
  ]);
});

test("mouth movement and audio cues have their own replayable intervals", () => {
  const cue =
    "Marker Articulation answer one At Thursday. Marker Prolongation answer one At Could we do.";
  expect(markers(cue).map((m) => m.kind)).toEqual(["prolongation", "pause", "articulation"]);
  expect(markers(cue, { ...answer, frames: undefined }).map((m) => m.kind)).toEqual([
    "prolongation",
    "pause",
  ]);
});

test("grammar needs retained original words and a distinct alternative", () => {
  const cue = "Marker Grammar answer one Original could we do Replacement Could we try.";
  expect(markers(cue)[0]).toEqual({
    kind: "grammar",
    startMs: 200,
    endMs: 1200,
    original: "Could we do",
    suggestion: "Could we try",
  });
  for (const bad of [
    cue.replace("could", "does"),
    cue.replace("try", "do"),
    cue.replace("one", "two"),
    cue.replace("Could we try", "<i>unsafe"),
  ]) {
    expect(markers(bad)).toEqual([{ kind: "pause", ...gap }]);
  }
  expect(markers(cue, { ...answer, corrected: true })).toEqual([]);
  expect(markers(cue, { ...answer, take: { ...answer.take, interrupted: true } })).toEqual([]);
});

test("unsupported or incomplete reports cannot rate the conversation", () => {
  for (const raw of [
    report,
    `${report.replace("yes", "maybe")} End review.`,
    `${report.replace("answer one", "answer two")} End review.`,
    `${report.replace("zero", "one")} End review.`,
  ]) {
    expect(parseReview(raw, 1)).toBeUndefined();
  }
  expect(parseReview(`${report} End review.`, 2)).toBeUndefined();
});

test("fragment timing excludes earlier turns, preserves repetitions and splits on word boundaries", () => {
  const result = phrases(
    [
      { text: "Earlier", startMs: 100, endMs: 900 },
      { text: "I I", startMs: 980, endMs: 1200 },
      { text: " b-", startMs: 1190, endMs: 1440 },
      { text: "b-booked", startMs: 1460, endMs: 1600 },
      { text: " Thursday", startMs: 2400, endMs: 2600 },
    ],
    1000,
    1500,
  );
  expect(result).toEqual([
    { text: "I I b-b-booked", startMs: 0, endMs: 600 },
    { text: "Thursday", startMs: 1400, endMs: 1500 },
  ]);
  for (const text of ["I I booked", "b-b-booked", "أنا أنا"]) {
    expect(checkpoints({ ...answer, segments: [{ ...before, text }] }).map((m) => m.kind)).toEqual([
      "repetition",
      "pause",
    ]);
  }
  expect(checkpoints({ ...answer, segments: [{ ...before, text: "I booked" }] })).toEqual([
    { kind: "pause", ...gap },
  ]);
});
