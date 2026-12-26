import { expect, test } from "@playwright/test";
import { checkSizes, checkWidth, useArabic } from "./arabicLayout";
import { hangUp, openArabicRehearsal, ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { enlargeText, stored } from "./features";

test("Arabic review preserves an English conversation, saved note and usage when switching back", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page);
  await enlargeText(page);
  await useArabic(page);
  await openArabicRehearsal(page);
  await press(page, "ابدأ");
  await expect(page.getByRole("heading", { name: "Does Tuesday work for you?" })).toHaveCSS(
    "direction",
    "ltr",
  );
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "{}")).toMatchObject({
    language: "English",
  });
  await press(page, "تسجيل");
  await press(page, "إرسال");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  await hangUp(page, "ar");
  await expect(page.getByRole("heading", { name: "المراجعة" })).toBeVisible();
  await expect(page.getByText("Try offering a specific time.")).toHaveCSS("direction", "ltr");
  await page.getByText("قارن", { exact: true }).click();
  const benchmark = page.getByRole("table", { name: "المقارنة" });
  await expect(benchmark.getByRole("cell", { name: "13.2 ث" })).toBeVisible();
  await expect(benchmark.getByRole("cell", { name: "جزئيًا" })).toBeVisible();
  await press(page, "الإجابات");
  const seek = page.getByRole("slider", { name: "موضع التشغيل" });
  await expect(seek).toHaveCSS("direction", "ltr");
  await seek.press("ArrowRight");
  await expect(seek).toHaveValue("100");
  await press(page, "تحليل الكلام");
  await expect(page.getByRole("table", { name: "توقيت الإجابة" })).toBeVisible();
  await checkSizes(page);
  await press(page, "إنهاء");
  await page.getByLabel("النص").check();
  await page.getByText("تقييماتك وملاحظتك").click();
  await page
    .getByRole("group", { name: "وصلت فكرتي بوضوح." })
    .getByRole("button", { name: "نعم" })
    .click();
  const note = "سأعرض المشروع A-42 غدًا.";
  await expect(page.getByLabel("ملاحظة خاصة")).toHaveCSS("direction", "rtl");
  await page.getByLabel("ملاحظة خاصة").fill(note);
  await checkSizes(page);
  await press(page, "تم");
  await press(page, "حفظ");
  await press(page, "التقدّم");
  await page.getByRole("button", { name: /تدريب محفوظ/ }).click();
  await expect(page.getByText(/checkout is broken/)).toHaveCSS("direction", "ltr");
  await press(page, "القياسات");
  await expect(page.getByText(note)).toHaveCSS("direction", "rtl");
  const summary = await page.evaluate(async () => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    return (await bridge.invoke("history", {}))[0].summary;
  });
  expect(summary).toMatchObject({
    exercise: "conversation-personal",
    language: "English",
    durationMs: 17000,
    clarity: 3,
    conversation: { assessment: { goal: "partly" } },
  });
  await press(page, "حذف");
  await press(page, "إلغاء");
  await press(page, "الاستخدام");
  await expect(page.locator(".statistics").getByText("1", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^مدة المكالمة/ }).click();
  await expect(
    page.getByRole("group", { name: "مدة المكالمة حسب اليوم" }).getByRole("radio"),
  ).toHaveCount(7);
  await page.getByRole("region", { name: "حسب الجلسة" }).getByRole("button").first().click();
  await expect(page.getByRole("definition").filter({ hasText: "1:00" }).first()).toBeVisible();
  await page.keyboard.press("Escape");
  await checkWidth(page);
  await press(page, "مسح الاستخدام");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "مسح الاستخدام" })).toBeFocused();
  await press(page, "الإعدادات");
  await page.getByRole("combobox", { name: "لغة التطبيق" }).selectOption("en");
  await press(page, "Progress");
  await page.getByRole("button", { name: /Saved practice/ }).click();
  await press(page, "Measurements");
  await expect(page.getByText(note)).toHaveCSS("direction", "rtl");
  await expect(
    page.getByRole("region", { name: "Your ratings" }).getByText("Yes", { exact: true }),
  ).toBeVisible();
  await press(page, "Usage");
  await expect(page.locator(".statistics")).toContainText("1:00");
  expect(await stored(page, "conversationReplies")).toBe("3");
});
test("Arabic saved comparisons keep long recordings, ratings and mixed notes in the column", async ({
  page,
}) => {
  await openDesktop(page);
  await page.evaluate(async () => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    const summary = {
      exercise: "conversation-drill-call",
      language: "English",
      followUp: false,
      durationMs: 119000,
      speechMs: 84800,
      gaps: 22,
      wpm: 198,
      clarity: 1,
      findingWords: 2,
      ease: 3,
      conversation: {
        version: 1,
        answers: 12,
        model: "gpt-realtime-2.1-mini",
        difficulty: "challenging",
        mode: "natural",
        recordingMs: 1410000,
        spanMs: 1300000,
        speechMs: 998000,
        gaps: 140,
        gapMs: 302000,
        words: 4200,
        pitchTurns: 11,
        pitchSum: 212,
        endingTurns: 4,
        assessment: { clarity: "partly", relevance: "yes", goal: "insufficient" },
      },
    };
    for (const value of [-10, 10]) {
      await bridge.invoke("save_session", {
        request: {
          summary: { ...summary, conversation: { ...summary.conversation, endingSum: value } },
          reflection: "موعد المشروع Project-A-42 ".repeat(17),
        },
      });
    }
  });
  await useArabic(page);
  await press(page, "التقدّم");
  const row = page.getByRole("button", { name: /مكالمة تدريبية/ }).first();
  await row.click();
  await press(page, "القياسات");
  await page.getByText("قارن", { exact: true }).click();
  const table = page.getByRole("table", { name: "المقارنة" });
  await expect(table.getByRole("columnheader")).toHaveCount(3);
  await checkSizes(page);
  const columns = await table
    .getByRole("columnheader")
    .evaluateAll((headers) => headers.map((node) => node.getBoundingClientRect().x));
  expect(columns).toEqual(columns.toSorted((a, b) => b - a));
  await expect(
    page.getByRole("table", { name: "توقيت الإجابة" }).getByRole("columnheader"),
  ).toHaveCount(3);
  await page.keyboard.press("Escape");
  await expect(row).toBeFocused();
  await checkWidth(page);
});
