import { expect, type Page, test } from "@playwright/test";
import { openArabicRehearsal, ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { enlargeText, stored } from "./features";

async function checkWidth(page: Page) {
  const overflow = await page
    .locator("main, .surface, button, table, fieldset, .usage-chart")
    .evaluateAll((nodes) =>
      nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.className),
    );
  expect(overflow).toEqual([]);
}

async function checkSizes(page: Page) {
  await page.setViewportSize({ width: 1136, height: 782 });
  await page.locator("html").evaluate((node) => node.style.removeProperty("font-size"));
  await checkWidth(page);
  await page.setViewportSize({ width: 760, height: 580 });
  await enlargeText(page);
  await checkWidth(page);
}

async function useArabic(page: Page) {
  await press(page, "Settings");
  await page.getByRole("combobox", { name: "App language" }).selectOption("ar");
}

test("Arabic review preserves an English conversation, saved note and usage when switching back", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page);
  await press(page, "End practice");
  await enlargeText(page);
  await useArabic(page);
  await openArabicRehearsal(page);
  await press(page, "ابدأ المحادثة");
  await expect(page.getByRole("heading", { name: "Does Tuesday work for you?" })).toHaveCSS(
    "direction",
    "ltr",
  );
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "{}")).toMatchObject({
    language: "English",
  });
  await press(page, "ابدأ التحدث");
  await press(page, "إرسال الرد");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  await press(page, "إنهاء المحادثة");
  await expect(page.getByRole("heading", { name: "المراجعة" })).toBeVisible();
  await expect(page.getByText("Try offering a specific time.")).toHaveCSS("direction", "ltr");
  await page.getByText("مقاييس المحادثة", { exact: true }).click();
  const benchmark = page.getByRole("table", { name: "مقاييس المحادثة" });
  await expect(benchmark.getByRole("cell", { name: "13.2 ث" })).toBeVisible();
  await expect(benchmark.getByRole("cell", { name: "جزئيًا" })).toBeVisible();
  const seek = page.getByRole("slider", { name: "موضع التشغيل" });
  await expect(seek).toHaveCSS("direction", "ltr");
  await seek.press("ArrowRight");
  await expect(seek).toHaveValue("100");
  await press(page, "التوقيت والإلقاء");
  await expect(page.getByRole("table", { name: "توقيت الإجابة" })).toBeVisible();
  await checkSizes(page);

  await press(page, "إنهاء");
  await page.getByLabel("الاحتفاظ بنص الإجابة").check();
  await page.getByText("تقييماتك وملاحظتك").click();
  await page.getByLabel("وصلت فكرتي بوضوح.").selectOption("3");
  const note = "سأعرض المشروع A-42 غدًا.";
  await expect(page.getByLabel("ملاحظة خاصة")).toHaveCSS("direction", "rtl");
  await page.getByLabel("ملاحظة خاصة").fill(note);
  await checkSizes(page);
  await press(page, "حفظ وإنهاء");
  await press(page, "التقدّم");
  await page.getByRole("button", { name: /تدريبك · محادثة مع الذكاء الاصطناعي/ }).click();
  await expect(page.getByText(note)).toHaveCSS("direction", "rtl");
  await expect(page.getByText(/checkout is broken/)).toHaveCSS("direction", "ltr");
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
  await expect(page.getByRole("button", { name: /^الجلسات/ })).toContainText("1");
  await page.getByRole("button", { name: /^مدة البث/ }).click();
  await expect(
    page.getByRole("group", { name: "مدة البث حسب اليوم" }).getByRole("radio"),
  ).toHaveCount(7);
  await page.getByRole("region", { name: "حسب الجلسة" }).locator("summary").click();
  await expect(page.getByRole("definition").first()).toHaveText("1:00");
  await checkWidth(page);
  await press(page, "مسح الاستخدام");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "مسح الاستخدام" })).toBeFocused();
  await press(page, "الإعدادات");
  await page.getByRole("combobox", { name: "لغة التطبيق" }).selectOption("en");
  await press(page, "Progress");
  await page.getByRole("button", { name: /Your rehearsal · AI conversation/ }).click();
  await expect(page.getByText(note)).toHaveCSS("direction", "rtl");
  await expect(
    page.getByRole("region", { name: "Your ratings" }).getByText("Yes", { exact: true }),
  ).toBeVisible();
  await press(page, "Usage");
  await expect(page.getByRole("button", { name: /^Live time/ })).toContainText("1:00");
  expect(await stored(page, "conversationReplies")).toBe("3");
});

test("Arabic monthly costs and token counts keep digits together and keyboard navigation follows the bars", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark", contrast: "more" });
  await openDesktop(page);
  await page.clock.setFixedTime(new Date(2026, 8, 24));
  await page.evaluate(() => {
    const usage = Array.from({ length: 17 }, (_, i) => ({
      id: i + 1,
      sessionId: i + 1,
      createdMs: new Date(2026, 8 - i, 8).getTime(),
      model: i % 2 ? "gpt-realtime-2.1-mini" : "gpt-6-luna",
      durationMs: 119000,
      kind: "answer",
      costUsd: i === 0 ? 0.000001 : i === 1 ? null : 123.65,
      tokens:
        i === 1
          ? null
          : { input: 997345, output: 10565, cached: 82250, audioInput: 17200, audioOutput: 200 },
    }));
    localStorage.setItem("usage", JSON.stringify(usage));
  });
  await useArabic(page);
  await press(page, "الاستخدام");
  await press(page, "كل الفترات");
  const chart = page.getByRole("group", { name: "التكلفة المقدّرة حسب الشهر" });
  const months = chart.getByRole("radio");
  await expect(months).toHaveCount(17);
  await page.getByText("تفاصيل النشاط والرموز").click();
  await page.getByRole("region", { name: "حسب الجلسة" }).locator("summary").first().click();
  await checkSizes(page);
  const split = await page.locator(".usage").evaluate((node) => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const issues: string[] = [];
    while (walker.nextNode()) {
      const text = walker.currentNode;
      const parent = text.parentElement;
      if (!parent) continue;
      const height = parseFloat(getComputedStyle(parent).lineHeight);
      for (const match of (text.nodeValue ?? "").matchAll(
        /[0-9][0-9.,:]*(?:\s*USD)?|الجلسات|الردود/g,
      )) {
        const range = new Range();
        range.setStart(text, match.index);
        range.setEnd(text, match.index + match[0].length);
        if (range.getBoundingClientRect().height > 1.5 * height) issues.push(match[0]);
      }
    }
    return issues;
  });
  expect(split).toEqual([]);
  await expect(months.last()).toBeChecked();
  const highlighted = chart.locator("label[data-highlight]");
  const barX = () => highlighted.evaluate((node) => node.getBoundingClientRect().x);
  const left = await barX();
  const height = () =>
    page.locator(".usage-chart").evaluate((node) => node.getBoundingClientRect().height);
  const initial = await height();
  await months.last().press("ArrowRight");
  await expect(months.nth(15)).toBeChecked();
  await expect(months.nth(15)).toBeFocused();
  expect(await barX()).toBeGreaterThan(left);
  expect(await height()).toBe(initial);
  await months.nth(15).press("ArrowLeft");
  await expect(months.last()).toBeChecked();
  await expect(months.last()).toBeFocused();
  await months.last().press("ArrowLeft");
  await expect(months.first()).toBeChecked();
  await expect(months.first()).toBeFocused();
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
  await page.getByText("مقاييس المحادثة", { exact: true }).click();
  await page.getByText("القياسات", { exact: true }).click();
  const table = page.getByRole("table", { name: "مقاييس المحادثة" });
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
