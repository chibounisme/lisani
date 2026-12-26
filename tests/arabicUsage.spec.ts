import { expect, test } from "@playwright/test";
import { checkSizes, useArabic } from "./arabicLayout";
import { openDesktop, press } from "./desktop";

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
  await page.getByRole("region", { name: "حسب الجلسة" }).getByRole("button").first().click();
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
  await months.last().press("ArrowLeft");
  await expect(months.first()).toBeChecked();
  await expect(months.first()).toBeFocused();
});
