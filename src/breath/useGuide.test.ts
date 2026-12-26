import { expect, it } from "vitest";
import { countdown, cue, guidedSeconds } from "./useGuide";

it.each([
  { minutes: 1, pace: 3, breaths: 10 },
  { minutes: 1, pace: 4, breaths: 7 },
  { minutes: 1, pace: 5, breaths: 6 },
  { minutes: 5, pace: 3, breaths: 50 },
  { minutes: 5, pace: 4, breaths: 37 },
  { minutes: 5, pace: 5, breaths: 30 },
] as const)("fits $breaths full breaths into $minutes min at $pace seconds each way", (rhythm) => {
  const { pace, breaths } = rhythm;
  const length = guidedSeconds(rhythm);
  expect(length).toBe(breaths * 2 * pace);
  expect(cue(rhythm, -countdown / 1000)).toEqual({ phase: "ready", seconds: 4 });
  expect(cue(rhythm, -1)).toEqual({ phase: "ready", seconds: 1 });
  for (let start = 0; start < length; start += 2 * pace) {
    expect(cue(rhythm, start)).toEqual({ phase: "in", seconds: pace });
    expect(cue(rhythm, start + pace)).toEqual({ phase: "out", seconds: pace });
    expect(cue(rhythm, start + 2 * pace - 1)).toEqual({ phase: "out", seconds: 1 });
  }
});
