import { expect, it } from "vitest";
import { regionalFormats } from "./format";
import { breathPace } from "./messages";

it("uses local digits without changing playback time", () => {
  const en = regionalFormats("en-US");
  expect(en.duration(59999)).toBe("0:59");
  expect(en.duration(60000)).toBe("1:00");
  expect(en.duration(6002000)).toBe("100:02");
  expect(regionalFormats("ar-EG").duration(65000)).toBe("١:٠٥");
  expect(regionalFormats("fr-FR").decimal(1.65)).toBe("1,7");
  expect(en.percent(0.776)).toBe("78%");
  expect(regionalFormats("ar-EG").percent(0.75)).toContain("٧٥");
  expect(en.dollars(0.0045)).toBe("$0.0045");
  expect(en.dollars(0.002)).toBe("$0.002");
  expect(en.dollars(0.2)).toBe("$0.20");
  expect(en.dollars(0.0000001)).toBe("<$0.00001");
  expect(en.dollars(0)).toBe("$0.00");
  expect(en.dollars(1.236)).toBe("$1.24");
  expect(regionalFormats("fr-FR").dollars(0.0045)).toContain("0,0045");
});

it("describes the breath rhythm", () => {
  expect(breathPace(4)).toContain("s in · ");
});
