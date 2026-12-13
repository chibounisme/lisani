import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { command } from "./features";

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

test("practice and settings stay readable with a keyboard and no network", async ({ page }) => {
  const outside: string[] = [];
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "127.0.0.1") return route.continue();
    outside.push(url.origin);
    return route.abort();
  });
  await openDesktop(page, { model: "missing" });
  await checkScreen(page, "Today");
  await command(page, "rehearsal");
  await checkScreen(page, "Rehearsal");
  await page.keyboard.press("Escape");
  await press(page, "Settings");
  await checkScreen(page, "Settings");
  await page.getByRole("switch", { name: "Larger text" }).check();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 760, height: 580 });
  await press(page, "Practice");
  await checkScreen(page, "Library");
  await press(page, "Today");
  await press(page, "Start practice");
  await checkScreen(page, "Prompt");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(page.getByText("Recording", { exact: true })).toBeVisible();
  await checkScreen(page, "Recording");
  await page.keyboard.press("ControlOrMeta+Enter");
  await checkScreen(page, "First review");
  await press(page, "Ask a follow-up");
  await checkScreen(page, "Follow-up");
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await press(page, "See details");
  await checkScreen(page, "Review");
  await press(page, "Finish");
  await checkScreen(page, "Finish");
  await press(page, "Save and finish");
  await press(page, "Progress");
  await checkScreen(page, "Progress");
  expect(outside).toEqual([]);
});

test("each new step starts at its title, even after scrolling a long review", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  for (const name of [
    "Start practice",
    "Start speaking",
    "Done speaking",
    "Ask a follow-up",
    "Start speaking",
    "Done speaking",
    "See details",
  ])
    await press(page, name);
  const title = page.getByRole("heading", { level: 1 });
  await page.mouse.move(380, 300);
  await page.mouse.wheel(0, 2500);
  await expect(title).not.toBeInViewport();
  await press(page, "Finish");
  await expect(title).toHaveText("Finish practice");
  await expect(title).toBeInViewport({ ratio: 1 });
  await expect(title).toBeFocused();
  await press(page, "Back to review");
  await expect(title).toBeFocused();
});
