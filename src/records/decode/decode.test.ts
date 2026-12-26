import { expect, it } from "vitest";
import { astra, blankCall, type Call } from "../call";
import { outline } from "../summary";
import { readSummary } from "./outline";
import { readRecord } from "./record";

function example(): Call {
  return {
    ...blankCall({
      title: "",
      scene: { listener: "Manager", situation: "Set a date" },
      parentId: "first",
      parentAt: 0,
    }),
    status: "complete",
    id: "a",
    durationMs: 4000,
    turns: [{ speaker: "you", id: "t", text: "غدوة", startMs: 100, endMs: 3900 }],
    reflection: "Private",
    ease: "hard",
    language: "Tunisian Arabic",
    measured: [
      {
        turnId: "t",
        startMs: 100,
        endMs: 3900,
        delivery: {
          signal: "usable",
          speechMs: 550,
          spanMs: 1100,
          gaps: [{ startMs: 2000, endMs: 2550 }],
          pitchChange: null,
          ending: null,
        },
      },
    ],
    review: {
      version: 1,
      state: "complete",
      model: astra,
      language: "ar",
      checked: [[0, 4000]],
      missing: [],
      videoFrames: [],
      findings: [],
    },
  };
}

it("a pause after leading silence is measured from the recording start", () => {
  const { call, damaged } = readRecord(example(), "a");
  expect(damaged).toBe(false);
  expect(call.measured[0]?.delivery.gaps).toEqual([{ startMs: 2000, endMs: 2550 }]);
  expect(call.parentAt).toBe(0);
});

it("rejects overlapping or out-of-bounds review windows before a paid retry", () => {
  for (const missing of [
    [[5, 4001]],
    [
      [0, 200],
      [100, 300],
    ],
    [[900, 800]],
    [
      [50, 60],
      [0, 40],
    ],
  ]) {
    const item = example();
    if (item.review) item.review.missing = missing as [number, number][];
    const { call, damaged } = readRecord(item, "a");
    expect(damaged).toBe(true);
    expect(call.review).toBeUndefined();
    expect(call.turns).toEqual(item.turns);
  }
});

it("a summary preserves the permitted excerpt and excludes private fields even on unexpected input", () => {
  const item = example();
  const safe = readSummary({ ...item, ...outline(item) });
  expect(safe).toMatchObject({ parentAt: 0, firstLine: "غدوة", ease: "hard" });
  for (const key of ["turns", "reflection", "takes", "measured", "review", "decisions"]) {
    expect(safe).not.toHaveProperty(key);
  }
});

it("limits malformed labels and times without promoting them to evidence", () => {
  const item = example();
  const broken = JSON.parse(
    JSON.stringify({
      ...outline(item),
      goalAt: "3",
      clarityAt: -1,
      firstLine: {},
      ease: {},
      language: "ar",
    }),
  );
  const safe = readSummary(broken);
  expect(safe.status).toBe("complete");
  expect(safe.goalAt).toBeUndefined();
  expect(safe.clarityAt).toBeUndefined();
  expect(safe.firstLine).toBeUndefined();
  expect(safe.ease).toBeUndefined();
});

it("a missing pause count cannot be reported as zero pauses", () => {
  const item = example();
  const missing = JSON.parse(
    JSON.stringify({ ...outline(item), delivery: { speechMs: 1000, spanMs: 2000, atMs: 120 } }),
  );
  expect(readSummary(missing).delivery).toBeUndefined();
});
