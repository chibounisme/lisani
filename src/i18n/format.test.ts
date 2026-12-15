import { expect, it } from "vitest";
import { regionalFormats } from "./format";
import { breathPace, timingSummary } from "./messages";

it("uses local digits without changing playback time", () => {
  const en = regionalFormats("en-US");
  expect(en.duration(59999)).toBe("0:59");
  expect(en.duration(60000)).toBe("1:00");
  expect(en.duration(6002000)).toBe("100:02");
  expect(regionalFormats("ar-EG").duration(65000)).toBe("١:٠٥");
  expect(regionalFormats("fr-FR").decimal(1.65)).toBe("1,7");
  expect(en.secondsValue(1.2345)).toBe("1.235");
  expect(en.dollars(0.0045)).toBe("0.0045");
  expect(en.dollars(0.002)).toBe("0.002");
  expect(en.dollars(0.2)).toBe("0.20");
});

it("describes only the timing offered for sharing", () => {
  const take = { speechMs: 4000, durationMs: 6000 };
  expect(timingSummary(take)).not.toContain("pause");
  const gap = { startMs: 1200, endMs: 2000 };
  expect(timingSummary({ ...take, gap })).toContain("Longest pause");
  expect(breathPace(4)).toContain("s in · ");
});
