import { expect, it } from "vitest";
import { errorCode, errorValue, explain } from "./errors";

it.each([
  ["error.callBusy", "A call is already in progress.", "هناك مكالمة جارية."],
  ["error.waitCall", "Wait for the call to connect.", "انتظر حتى يكتمل الاتصال."],
  ["error.playbackRange", "Choose a shorter playback range.", "اختر مقطعًا أقصر للتشغيل."],
  [
    errorCode("rejectedKey"),
    "OpenAI rejected the key. Check your key in Settings.",
    "رفضت OpenAI المفتاح. تحقّق من مفتاحك في الإعدادات.",
  ],
  [errorCode("updateKey"), "Couldn’t update your OpenAI key.", "تعذّر تحديث مفتاح OpenAI."],
])("localizes the same stored error %s in both languages", (code, english, arabic) => {
  const value = errorValue(code);
  expect(explain("en", value)).toBe(english);
  expect(explain("ar", value)).toBe(arabic);
});

it("leaves custom messages and quoted words intact", () => {
  const custom = "نحب نكمّل الفكرة. Elle a dit «Wait for the call to connect.»";
  expect(explain("ar", custom)).toBe(custom);
});

it("keeps unknown codes, exception and provider payload details out of both languages", () => {
  for (const cause of [
    "error.missing",
    "error.__proto__",
    new Error("server details"),
    { error: { message: "server details" } },
  ]) {
    expect(explain("en", cause)).toBe("That didn’t work. Please try again.");
    expect(explain("ar", cause)).toBe("تعذّر إتمام العملية. حاول مجددًا.");
  }
});
