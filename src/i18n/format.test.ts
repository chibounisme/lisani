import { expect, it } from "vitest";
import { regionalFormats } from "./format";

it("uses 0–9 in both languages without changing playback time", () => {
  const en = regionalFormats("en-US");
  expect(en.duration(59999)).toBe("0:59");
  expect(en.duration(60000)).toBe("1:00");
  expect(en.duration(6002000)).toBe("100:02");
  expect(regionalFormats("ar-EG").duration(65000)).toBe("1:05");
  expect(regionalFormats("fr-FR").decimal(1.65)).toBe("1,7");
  expect(en.percent(0.776)).toBe("78%");
  expect(regionalFormats("ar-EG").percent(0.75)).toContain("75");
  expect(en.dollars(0.0045)).toBe("$0.0045");
  expect(en.dollars(0.002)).toBe("$0.002");
  expect(en.dollars(0.2)).toBe("$0.20");
  expect(en.dollars(0.0000001)).toBe("<$0.00001");
  expect(en.dollars(0)).toBe("$0.00");
  expect(en.dollars(1.236)).toBe("$1.24");
  expect(regionalFormats("fr-FR").dollars(0.0045)).toContain("0,0045");
});

it("keeps precise replay intervals distinct in both languages", () => {
  for (const locale of ["en-US", "ar-TN"]) {
    const { precise } = regionalFormats(locale);
    expect(precise(0)).toBe("0:00.0");
    expect(precise(59_999)).toBe("0:59.999");
    expect(precise(60_001)).toBe("1:00.001");
    expect(precise(60_010)).toBe("1:00.01");
    expect(precise(60_100)).toBe("1:00.1");
  }
});

it("keeps the USD label unambiguous in RTL prices", () => {
  const ar = regionalFormats("ar-EG");
  expect(ar.dollars(0.25)).toContain("USD");
  expect(ar.dollars(0.0000001)).toMatch(/^أقل من .*0\.00001.*USD/);
});

it("uses Arabic dates with 0–9 even when the system prefers other digits", () => {
  const ar = regionalFormats("ar-EG-u-nu-arab");
  const date = new Date(2026, 4, 21, 13, 35);
  expect(ar.month(date)).toContain("مايو");
  expect(ar.month(date)).toContain("2026");
  expect(ar.day(date)).toContain("21");
  expect(ar.stamp(date)).toContain(":35");
  expect(ar.duration(90000)).toBe("1:30");
  expect(ar.decimal(1.5)).toBe("1.5");
  expect(ar.number(1234)).toBe("1,234");
  expect(ar.percent(0.75)).toContain("75");
});
