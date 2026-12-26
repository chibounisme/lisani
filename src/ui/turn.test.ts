import { expect, test } from "vitest";
import { turnLimit, unusableTurn } from "./turn";

test.each([
  [turnLimit, false, undefined],
  [turnLimit + 1, false, "limit"],
  [2300, true, "interrupted"],
  [0, false, "interrupted"],
] as const)(
  "checks the finished recording (%d ms, interrupted %s)",
  (durationMs, interrupted, error) => {
    expect(unusableTurn({ durationMs, interrupted })).toBe(error);
  },
);
