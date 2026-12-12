import { expect, it } from "vitest";
import { regionalFormats } from "./format";
import { takeLabel } from "./messages";

it("uses local digits without changing playback time", () => {
  const en = regionalFormats("en-US");
  expect(en.duration(59999)).toBe("0:59");
  expect(en.duration(60000)).toBe("1:00");
  expect(en.duration(6002000)).toBe("100:02");
  expect(regionalFormats("ar-EG").duration(65000)).toBe("١:٠٥");
  expect(regionalFormats("fr-FR").decimal(1.65)).toBe("1,7");
  expect(en.dollars(0.0045)).toBe("0.00450");
});

it("numbers the same takes in review and when saving", () => {
  const pair = [{}, { followUp: true }];
  expect(takeLabel(0, pair)).toBe("Answer");
  expect(takeLabel(1, pair)).toBe("Follow-up");
  expect(takeLabel(2, [...pair, ...pair])).toBe("Take 2 · Answer");
  expect(takeLabel(3, [...pair, ...pair])).toBe("Take 2 · Follow-up");
  expect(takeLabel(1, [{}, ...pair])).toBe("Take 2 · Answer");
  expect(takeLabel(2, [{}, ...pair])).toBe("Take 2 · Follow-up");
});
