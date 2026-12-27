import { expect, test } from "@playwright/test";
import { checkSizes, useArabic } from "../support/arabicLayout";
import { openDesktop, press } from "../support/desktop";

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
  await press(page, "النشاط حسب النموذج");
  await checkSizes(page);
  await page.keyboard.press("Escape");
  await page
    .getByRole("region", { name: "حسب الجلسة" })
    .getByRole("list")
    .getByRole("button")
    .first()
    .click();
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
  await page.keyboard.press("Escape");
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
  await expect(page.locator(".usage-sessions .library-open")).toHaveCount(1);
  await months.last().press("ArrowLeft");
  await expect(months.first()).toBeChecked();
  await expect(months.first()).toBeFocused();
  await page.getByRole("button", { name: /عرض كل التواريخ/ }).click();
  await expect(months.last()).toBeFocused();
  await expect(page.locator(".usage-sessions .library-open")).toHaveCount(8);
});

test("Arabic separates caller and reviewer prices and keeps the model names readable", async ({
  page,
}) => {
  await openDesktop(page);
  await useArabic(page);
  const model = page.getByRole("combobox", { name: "نموذج المراجعة" });
  await expect(model).toHaveAccessibleDescription(/صوتك ووصف الموقف/);
  await expect(model).toHaveValue("gpt-6.3-astra");
  await expect(model).toHaveAttribute("dir", "ltr");
  const video = page.getByRole("switch", { name: "إتاحة الفيديو لمراجعة Astra" });
  await expect(video).toHaveCount(0);
  await model.selectOption("gpt-6-luna");
  await expect(video).toHaveCount(0);
  await expect(model).toHaveAccessibleDescription(/دون صوت أو فيديو/);
  await expect(page.getByText(/دون صوت أو فيديو/)).toBeVisible();
  await page.evaluate(() => {
    const call = {
      id: 1,
      sessionId: 1,
      createdMs: Date.now(),
      model: "gpt-live-1.2",
      kind: "live",
      durationMs: 40000,
      activeMs: 60000,
      videoMs: 0,
      answers: 0,
      costUsd: 0.05,
      tokens: null,
    };
    const review = {
      id: 2,
      sessionId: 1,
      createdMs: Date.now(),
      model: "gpt-6.3-astra",
      kind: "review",
      durationMs: 0,
      costUsd: 0.0456,
      tokens: { input: 3200, output: 500, cached: 0, audioInput: 0, audioOutput: 0 },
    };
    localStorage.setItem("usage", JSON.stringify([call, review]));
  });
  await press(page, "الاستخدام");
  const total = page.locator(".usage-spend dd");
  await expect(total).toContainText(/0\.0956.*USD/);
  await expect(page.locator(".usage-summary")).toContainText(
    /المكالمات.*0\.05.*المراجعات.*0\.0456/,
  );
  await page.getByText("كيف تُقدَّر التكلفة؟").click();
  await expect(page.getByText(/للمراجعة تكلفة مستقلة/)).toBeVisible();
  const session = page
    .getByRole("region", { name: "حسب الجلسة" })
    .getByRole("list")
    .getByRole("button");
  await expect(session.locator("small bdi")).toHaveAttribute("dir", "ltr");
  await expect(session.locator("small bdi")).toHaveText("GPT-Live 1.2 + GPT-6.3 Astra");
  await session.click();
  const table = page.getByRole("table", { name: "تكاليف الجلسة" });
  await expect(table.getByRole("rowheader")).toHaveText([
    /محادثة.*GPT-Live 1.2/,
    /طلب مراجعة.*GPT-6.3 Astra/,
  ]);
  await checkSizes(page);
  await page.keyboard.press("Escape");
  await page.getByRole("combobox", { name: "تصفية حسب النموذج" }).selectOption("gpt-6.3-astra");
  await expect(total).toContainText(/0\.0456.*USD/);
  await expect(page.locator(".usage-sessions h2 span")).toHaveText("1");
  await checkSizes(page);
});
