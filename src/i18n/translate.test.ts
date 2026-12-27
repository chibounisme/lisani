import { expect, it } from "vitest";
import { recording } from "./setup";
import { message } from "./translate";
import { usage } from "./usage";

it("inserts mixed-language data literally without interpreting ICU or tags", () => {
  const text = "Nour · <USB> {count, plural, other {#}} بالعربي";
  expect(recording.en.defaultInput(text)).toBe(`System default · ${text}`);
  expect(recording.ar.defaultInput(text)).toBe(`افتراضي النظام · \u2068${text}\u2069`);
  expect(recording.ar.shortcut("كتم الصوت", "⌘ Return")).toBe("كتم الصوت · \u2066⌘ Return\u2069");
});

it("keeps the language attached to a cached message", () => {
  const template = "{count, plural, one {singular} two {dual} other {#}}";
  expect(message("ar", template, { count: 2 })).toBe("dual");
  expect(message("en", template, { count: 2 })).toBe("2");
  expect(message("ar", template, { count: 2 })).toBe("dual");
  expect(usage.ar.tokens(103)).toBe("103 رموز");
});

it("keeps charges readable as counts change", () => {
  expect(usage.en.cached(1)).toContain("1 cached token.");
  expect(usage.en.cacheWrites(3)).toContain("3 cache write tokens.");
  expect(usage.ar.example.duration(2)).toContain("دقيقتان");
  expect(usage.ar.example.duration(10)).toContain("10 دقائق");
});
