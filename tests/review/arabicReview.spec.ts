import { expect, test } from "@playwright/test";
import { messages } from "../../src/replay/retry/messages";
import { checkSizes, checkWidth, useArabic } from "../support/arabicLayout";
import { hangUp, ready, signalReply } from "../support/conversation";
import { openDesktop, press } from "../support/desktop";
import { enlargeText, stored } from "../support/features";

import { latest, requests, set, settle, yourTurn } from "../support/sessions";

test("Arabic review keeps English and Tunisian words, right-to-left notes and independent Usage", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page, {}, {}, { appLanguage: "ar" });
  await enlargeText(page);
  await press(page, "ابدأ");
  const captions = page.locator(".live-caption p");
  await expect(captions.first()).toHaveText("هل يناسبك يوم الثلاثاء؟");
  await expect(page.getByRole("button", { name: "كتم الصوت", exact: true })).toHaveAttribute(
    "title",
    /\u2066(⌘ Return|Ctrl Enter)\u2069/u,
  );
  await expect(captions.first()).toHaveCSS("direction", "rtl");
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "{}")).toMatchObject({
    language: "Arabic",
  });
  await set(page, "finalReading", "I can send the report on Thursday.");
  await page.clock.runFor(1450);
  await signalReply(page);
  await expect(captions.last()).toContainText("Thursday");
  await expect(captions.last()).toHaveCSS("direction", "ltr");
  await set(page, "finalReading", "خلّينا نحدّدوا موعد الخميس، jeudi à 10h.");
  await page.clock.runFor(2030);
  await signalReply(page);
  await expect(captions.last()).toHaveCSS("direction", "rtl");
  await hangUp(page, "ar");
  await settle(page);
  await expect(page.getByRole("region", { name: "المحادثة حسب التوقيت" })).toBeVisible();
  await expect(page.getByText("عبّرت عن اختيارك بوضوح.").first()).toHaveCSS("direction", "rtl");
  const seek = page.getByRole("slider", { name: "موضع التشغيل" });
  await expect(seek).toHaveCSS("direction", "ltr");
  await seek.press("ArrowRight");
  await expect(seek).toHaveValue("1000");
  await checkSizes(page);
  await yourTurn(page, 0);
  await press(page, "المساعدة");
  await press(page, "العودة إلى المراجعة");
  await expect(page.locator(".moment-source .quotation")).toHaveCSS("direction", "ltr");
  await page.getByText("قياسات هذا الردّ").click();
  await checkSizes(page);
  await press(page, "تصحيح النص");
  await expect(page.getByRole("textbox")).toHaveCSS("direction", "ltr");
  await press(page, "إلغاء");
  await press(page, "ملاحظة خاصة");
  const note = "تردّدت شوية في كلمة Project-A42، لكن وصّلت الفكرة.";
  await page.getByRole("textbox").fill(note);
  await expect(page.getByRole("textbox")).toHaveCSS("direction", "rtl");
  await press(page, "اختلف حسب اللحظة");
  await checkSizes(page);
  await press(page, "حفظ التغييرات");
  await expect.poll(async () => (await latest(page)).reflection).toBe(note);
  await press(page, "تفاصيل المكالمة");
  await page.getByRole("combobox", { name: "لغة الحديث" }).selectOption("Tunisian Arabic");
  await expect(page.locator(".call-info option:checked")).toHaveText("العربية التونسية");
  await press(page, "تم");
  await press(page, "الاستخدام");
  await checkWidth(page);
  await press(page, "الإعدادات");
  await page.getByRole("combobox", { name: "لغة التطبيق" }).selectOption("en");
  await press(page, "History");
  await page.locator(".library-open").click();
  await yourTurn(page, 1);
  await expect(page.locator(".moment-source .quotation")).toHaveCSS("direction", "rtl");
  await press(page, "Private reflection");
  await expect(page.getByRole("textbox")).toHaveValue(note);
  await expect(page.getByRole("button", { name: "It varied" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect((await latest(page)).language).toBe("Tunisian Arabic");
  expect(await requests(page)).toHaveLength(1);
  expect((await requests(page))[0]?.language).toBe("ar");
});

test("Arabic retries, a chosen pause and a private take fit a narrow window", async ({ page }) => {
  await ready(page, {}, {}, { appLanguage: "ar" });
  await set(page, "finalReading", "نحب نكمّل الفكرة على راحتي.");
  await press(page, "ابدأ");
  await expect(page.getByRole("meter")).toBeVisible();
  await page.clock.runFor(1400);
  await signalReply(page);
  await expect(page.locator(".live-caption p").last()).toContainText("نحب");
  await hangUp(page, "ar");
  await settle(page);
  await yourTurn(page);
  await page.locator(".phrase-break summary").click();
  await press(page, messages.ar.pauseAfter("الفكرة"));
  await checkSizes(page);
  await press(page, "جرّب بمفردك");
  await press(page, "بدء المحاولة");
  await expect(page.getByRole("button", { name: "إنهاء المحاولة" })).toBeVisible();
  await page.clock.runFor(1100);
  await press(page, "إنهاء المحاولة");
  await expect(page.getByRole("button", { name: "المحاولة 1" })).toBeVisible();
  await checkSizes(page);
  expect(await requests(page)).toHaveLength(1);
});

test("Arabic saved comparisons keep long recordings, ratings and mixed notes in the column", async ({
  page,
}) => {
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
  await openDesktop(page, {
    legacy: [-10, 10].map((endingSum, i) => ({
      id: i + 1,
      createdMs: Date.UTC(2026, 1, i + 1),
      summary: { ...summary, conversation: { ...summary.conversation, endingSum } },
      reflection: "موعد المشروع Project-A-42 ".repeat(17),
    })),
  });
  await useArabic(page);
  await press(page, "السجل");
  const row = page.locator(".library-open").first();
  await row.click();
  await press(page, "القياسات");
  await page.getByText("قارن", { exact: true }).click();
  const table = page.getByRole("table", { name: "المقارنة" });
  await expect(
    page.getByRole("table", { name: "توقيت الإجابة" }).getByRole("columnheader"),
  ).toHaveCount(3);
  await expect(table.getByRole("columnheader")).toHaveCount(3);
  await checkSizes(page);
  const columns = await table
    .getByRole("columnheader")
    .evaluateAll((headers) => headers.map((node) => node.getBoundingClientRect().x));
  expect(columns).toEqual(columns.toSorted((a, b) => b - a));
  await page.keyboard.press("Escape");
  await expect(row).toBeFocused();
  await checkWidth(page);
});
