import { expect, it } from "vitest";
import { explain } from "../desktop";
import { arabicError } from "./errors";
import { messages } from "./messages";
import { rejectedKey } from "./providerErrors";

it.each([
  ["A call is already in progress.", "هناك مكالمة جارية."],
  ["Wait for the call to connect.", "انتظر حتى يكتمل الاتصال."],
  ["Choose a shorter playback range.", "اختر مقطعًا أقصر للتشغيل."],
  [rejectedKey, "رفضت OpenAI المفتاح. تحقّق من مفتاحك في الإعدادات."],
  [messages.en.keyMessages.failed("OpenAI"), messages.ar.keyMessages.failed("OpenAI")],
])("localizes the exact desktop error %s", (original, translated) => {
  expect(explain(original)).toBe(original);
  expect(arabicError(original)).toBe(translated);
});

it("leaves custom messages and quoted words intact", () => {
  const custom = "نحب نكمّل الفكرة. Elle a dit «Wait for the call to connect.»";
  expect(arabicError(custom)).toBe(custom);
});

it("keeps exception and provider payload details out of both languages", () => {
  for (const cause of [new Error("server details"), { error: { message: "server details" } }]) {
    expect(explain(cause)).toBe("That didn’t work. Please try again.");
    expect(arabicError(cause)).toBe("تعذّر إتمام العملية. حاول مجددًا.");
  }
});
