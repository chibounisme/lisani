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
    [
      document.documentElement,
      ...document.querySelectorAll("main, dialog[open], .setup-panel, .content, .session-content"),
    ].some((el) => el.scrollWidth > el.clientWidth + 1),
  );
  expect.soft(overflow, name).toBe(false);
}

test("home, practice, progress and settings work from the keyboard in a small window", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page, { mac: true });
  await press(page, "Settings");
  await page.getByRole("button", { name: "Theme" }).press("Enter");
  await page.getByRole("switch", { name: "Larger text" }).check();
  await checkScreen(page, "Theme");
  for (const screen of [
    "General",
    "Providers",
    "Conversation",
    "Coaching",
    "Progress",
    "Practice",
    "Today",
  ]) {
    const button = page.getByRole("button", { name: screen, exact: true });
    await button.focus();
    await page.keyboard.press("Enter");
    await checkScreen(page, screen);
  }
  const start = page.getByRole("button", { name: "Start rehearsing" });
  await expect(start).toBeInViewport({ ratio: 1 });
  await start.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "What do you want to say?" })).toBeFocused();
  await press(page, "Listener and goal");
  await expect(page.getByLabel("Who’s listening?")).toBeFocused();
  await checkScreen(page, "listener and goal");
  await page.keyboard.press("Escape");
  await press(page, "Set up AI partner");
  await page.getByRole("combobox", { name: "Conversation partner" }).selectOption("openai");
  await checkScreen(page, "partner setup");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("textbox", { name: "What do you want to say?" })).toBeFocused();
});

test("setup, speech, review and finish stay usable at maximum type size", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page);
  await page.evaluate(() => document.documentElement.classList.add("large"));
  await checkScreen(page, "scenario");
  await begin(page);
  await checkScreen(page, "turn");
  await press(page, "Conversation settings");
  await checkScreen(page, "active conversation settings");
  await press(page, "Cancel");
  await expect(page.getByRole("button", { name: "Conversation settings" })).toBeFocused();
  await press(page, "Start speaking");
  await expect(page.getByRole("log")).toContainText("Thursday");
  await checkScreen(page, "live");
  await press(page, "Done speaking");
  await press(page, "End conversation");
  await checkScreen(page, "review");
  const button = page.getByRole("button", { name: "Finish", exact: true });
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Finish practice" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Save options" })).toBeVisible();
  await checkScreen(page, "finish");
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  await expect(button).toBeInViewport({ ratio: 1 });
});

test("usage, updated model, and key controls remain accessible", async ({ page }) => {
  await ready(page);
  await press(page, "OpenAI settings");
  await page.getByRole("button", { name: /Model and voice/ }).click();
  await checkScreen(page, "model");
  await press(page, "Test voice");
  await checkScreen(page, "paid preview");
  await press(page, "Cancel");
  await press(page, "Manage");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Saved keys" })).toBeVisible();
  await checkScreen(page, "key settings");
  await press(page, "Remove OpenAI key");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await checkScreen(page, "remove key");
});

test("onboarding keeps both phrases and skip actions accessible at large text size", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page, { firstRun: true, mac: true, micAccess: "prompt" });
  await page.evaluate(() => {
    document.documentElement.classList.add("large");
    document.documentElement.dir = "rtl";
    document.documentElement.dataset.theme = "dark";
  });
  await page.getByText("I need an API key").click();
  await checkScreen(page, "key instructions");
  await expect(page.getByRole("button", { name: "Skip to Today" })).toBeInViewport({ ratio: 1 });
  await press(page, "Add key");
  await press(page, "Use OpenAI");
  await expect(page.getByRole("button", { name: "Allow microphone" })).toBeVisible();
  await checkScreen(page, "microphone permission");
  await press(page, "Allow microphone");
  await press(page, "Done");
  await checkScreen(page, "sentence picker");
  const purpose = page.getByRole("combobox", { name: "I want to" });
  await purpose.press("ArrowDown");
  await expect(page.locator(".intro-step output")).toContainText("explain my role");
  await expect(page.getByRole("button", { name: "Start sample call" })).toBeInViewport({
    ratio: 1,
  });
  await press(page, "Skip to Today");
});
