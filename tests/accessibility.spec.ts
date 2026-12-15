import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { begin, ready } from "./conversation";
import { openDesktop, press } from "./desktop";

async function checkScreen(page: Page, name: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const issues = violations.flatMap((v) => v.nodes.map((n) => [v.id, n.target, n.failureSummary]));
  expect.soft(issues, name).toEqual([]);
  const overflow = await page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll("main, dialog[open], .content")].some(
      (el) => el.scrollWidth > el.clientWidth + 1,
    ),
  );
  expect.soft(overflow, name).toBe(false);
}

test("home, practice, progress and settings work from the keyboard in a small window", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page, { mac: true });
  await press(page, "Settings");
  await page.getByRole("switch", { name: "Larger text" }).check();
  for (const screen of ["General", "Conversation", "Coaching", "Progress", "Practice", "Today"]) {
    const button = page.getByRole("button", { name: screen, exact: true });
    await button.focus();
    await page.keyboard.press("Enter");
    await checkScreen(page, screen);
  }
  const start = page.getByRole("button", { name: "New rehearsal" });
  await expect(start).toBeInViewport({ ratio: 1 });
  await start.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("What’s happening?")).toBeFocused();
  await checkScreen(page, "rehearsal");
  await page.keyboard.press("Escape");
  await press(page, "Set up AI partner");
  await checkScreen(page, "setup");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("dialog, speech, review and finish stay usable at maximum type size", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page);
  await page.evaluate(() => document.documentElement.classList.add("large"));
  await checkScreen(page, "scenario");
  await begin(page);
  await checkScreen(page, "turn");
  await press(page, "Start speaking");
  await expect(page.getByRole("log")).toContainText("Thursday");
  await checkScreen(page, "live");
  await press(page, "Done speaking");
  await press(page, "End conversation");
  await checkScreen(page, "review");
  const button = page.getByRole("button", { name: "Finish", exact: true });
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await checkScreen(page, "finish");
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  await expect(button).toBeInViewport({ ratio: 1 });
});

test("usage, updated model, and key controls remain accessible", async ({ page }) => {
  await ready(page);
  await page.getByLabel("Model and voice").click();
  await checkScreen(page, "model");
  await press(page, "Test voice");
  await checkScreen(page, "paid preview");
  await press(page, "Cancel");
  await press(page, "Manage");
  await checkScreen(page, "key settings");
});
