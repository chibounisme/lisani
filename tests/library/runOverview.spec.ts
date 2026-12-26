import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { scenarios } from "../../src/conversation/scenarios";
import { blankCall } from "../../src/records/call";
import { outline } from "../../src/records/summary";
import { openDesktop, press } from "../support/desktop";
import { enlargeText } from "../support/features";

test("History shows duration only once per conversation and keeps private words out of the list", async ({
  page,
}) => {
  const preset = scenarios[1];
  const call = blankCall({ title: preset.en, scene: preset.scene });
  call.status = "complete";
  call.durationMs = 34_000;
  call.language = "English";
  call.turns = [
    { id: "a", speaker: "you", text: "Will Thursday work?", startMs: 1200, endMs: 7500 },
  ];
  await openDesktop(page, {
    legacy: [
      {
        summary: {
          exercise: "conversation-personal",
          language: "French",
          durationMs: 17_000,
          signal: "interrupted",
        },
        createdMs: 1,
      },
    ],
  });
  await page.evaluate((args) => window.archiveNative("archive_create", args), {
    id: call.id,
    meta: call,
    summary: outline(call),
  });
  await press(page, "History");
  const rows = page.locator(".library-open");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText(preset.en);
  await expect(rows.first()).toContainText(/English.*0:34/);
  await expect(rows.last()).toContainText(/French.*0:17/);
  await expect(page.getByRole("main")).not.toContainText("Thursday");
  await page.getByRole("searchbox").fill("Thursday");
  await expect(rows).toHaveCount(1);
  await expect(rows).not.toContainText("Thursday");
});

test("legacy, interrupted and unreadable entries retain their own durations and deletion controls", async ({
  page,
}) => {
  await openDesktop(page, {
    damagedEntry: true,
    legacy: [
      { summary: { exercise: "free", durationMs: 45_000, speechMs: 30_400, gaps: 2 } },
      {
        summary: {
          exercise: "conversation-personal",
          language: "French",
          durationMs: 17_000,
          signal: "interrupted",
        },
      },
    ],
  });
  await press(page, "History");
  const rows = page.locator(".library-open");
  await expect(rows).toHaveText([/French.*0:17/, /Voice recording.*0:45/, /Unreadable summary/]);
  await expect(rows.last().locator(".library-time")).toHaveCount(0);
  await rows.nth(1).click();
  await press(page, "Delete");
  await press(page, "Delete practice");
  await expect(rows).toHaveCount(2);
  await expect(rows.last()).toBeFocused();
  await rows.first().click();
  await expect(
    page.getByText("The recording was interrupted. Some audio is missing."),
  ).toBeVisible();
  await press(page, "Delete");
  await press(page, "Delete practice");
  await expect(rows).toHaveCount(1);
  await press(page, "Clear history");
  await press(page, "Delete all practices");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
});

test("Arabic history localizes presets and keeps mixed-direction names readable at narrow widths", async ({
  page,
}) => {
  await page.setViewportSize({ width: 640, height: 580 });
  await page.emulateMedia({ colorScheme: "dark" });
  await openDesktop(page, {
    legacy: [
      {
        summary: { exercise: "conversation-personal", language: "English", durationMs: 17_000 },
        hasReview: true,
        listener: "A-42 مدير المشروع في قسم التصميم",
        createdMs: 1,
      },
    ],
  });
  const preset = scenarios[0];
  const call = blankCall({ title: preset.en, scene: preset.scene });
  call.language = "Tunisian Arabic";
  call.status = "partial";
  call.durationMs = 145_000;
  await page.evaluate((args) => window.archiveNative("archive_create", args), {
    id: call.id,
    meta: call,
    summary: outline(call),
  });
  await enlargeText(page);
  await press(page, "Settings");
  await page.getByRole("combobox", { name: "App language" }).selectOption("ar");
  await press(page, "السجل");
  const rows = page.locator(".library-open");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText(preset.ar);
  await expect(rows.first()).toContainText(/العربية التونسية.*2:25/);
  await expect(rows.last()).toContainText(/A-42.*الإنجليزية.*0:17/);
  await expect(rows.first()).not.toContainText(preset.en);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(violations.map((issue) => issue.id)).toEqual([]);
  for (const size of [17, 28]) {
    await page.locator("html").evaluate((node, px) => {
      node.style.fontSize = `${px}px`;
    }, size);
    const overflow = await page
      .locator("main, .library, .library-month, .library-open, .library-description")
      .evaluateAll((nodes) => nodes.some((n) => n.scrollWidth > n.clientWidth + 1));
    expect(overflow).toBe(false);
  }
  await press(page, "مسح السجلّ");
  await expect(page.getByRole("dialog")).toContainText("سيبقى سجلّ الاستخدام");
});
