import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { begin, ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { enlargeText } from "./features";
import { connect } from "./onboarding";

async function checkScreen(page: Page, name: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const issues = violations.flatMap((v) => v.nodes.map((n) => [v.id, n.target, n.failureSummary]));
  expect.soft(issues, name).toEqual([]);
  const overflow = await page.evaluate(() =>
    [
      document.documentElement,
      ...document.querySelectorAll("main, dialog[open], .setup-panel, .content"),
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
  await enlargeText(page);
  for (const screen of ["General", "Providers", "Conversation", "Progress", "Today"]) {
    const button = page.getByRole("button", { name: screen, exact: true });
    await button.focus();
    await page.keyboard.press("Enter");
    await checkScreen(page, screen);
  }
  const start = page.getByRole("button", { name: "Review scene" });
  await expect(start).toBeInViewport({ ratio: 1 });
  await start.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "What do you want to say?" })).toBeFocused();
  await page.keyboard.insertText("I need to ask my manager for one more day on the report.");
  await checkScreen(page, "personal rehearsal");
  await start.press("Enter");
  await checkScreen(page, "one person");
  await press(page, "Set up AI partner");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await checkScreen(page, "partner setup");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Set up AI partner" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("textbox", { name: "What do you want to say?" })).toBeFocused();
});

test("setup, speech, review and finish stay usable with enlarged text", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page);
  await enlargeText(page);
  await checkScreen(page, "scenario");
  await begin(page);
  await checkScreen(page, "turn");
  await press(page, "Start speaking");
  await expect(page.getByRole("meter")).toBeVisible();
  await checkScreen(page, "live");
  await press(page, "Send reply");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  const hangup = page.getByRole("button", { name: "Hang up" });
  await expect(hangup).toBeInViewport({ ratio: 1 });
  await checkScreen(page, "end conversation");
  await hangup.click();
  const prompt = page.getByRole("dialog", { name: "Hang up?" });
  await expect(prompt.getByRole("button", { name: "Cancel" })).toBeFocused();
  await checkScreen(page, "hang-up confirmation");
  await prompt.getByRole("button", { name: "Hang up" }).click();
  await expect(page.getByRole("region", { name: "Partner feedback" })).toBeVisible();
  await checkScreen(page, "review");
  const button = page.getByRole("button", { name: "Finish", exact: true });
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Finish practice" })).toBeVisible();
  await checkScreen(page, "finish");
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  await expect(button).toBeInViewport({ ratio: 1 });
});

test("usage, updated model, and key controls remain accessible", async ({ page }) => {
  await ready(page, { provider: "off" });
  await press(page, "Set up AI partner");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await page.getByText(/Voice and practice/).click();
  await checkScreen(page, "model");
  await press(page, "Test voice");
  await checkScreen(page, "paid preview");
  await press(page, "Cancel");
  await press(page, "Manage");
  await checkScreen(page, "key settings");
});

test("onboarding keeps the microphone and both final actions accessible at large text size", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page, { firstRun: true, mac: true, micAccess: "prompt" });
  await enlargeText(page);
  await page.evaluate(() => {
    document.documentElement.dir = "rtl";
    document.documentElement.dataset.theme = "dark";
  });
  await checkScreen(page, "welcome");
  await press(page, "Get started");
  await expect(page.getByRole("button", { name: "Back", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "What should we call you?" })).toBeFocused();
  await checkScreen(page, "profile");
  await page.getByRole("textbox", { name: "Name" }).fill("نور Mira");
  await press(page, "Continue");
  const key = page.getByLabel("OpenAI API key", { exact: true });
  await expect(key).toHaveAttribute("type", "password");
  await checkScreen(page, "key setup");
  await expect(key).toBeInViewport({ ratio: 1 });
  await connect(page);
  await expect(page.getByRole("button", { name: "Allow microphone" })).toBeVisible();
  await checkScreen(page, "microphone permission");
  await press(page, "Allow microphone");
  await expect(page.getByRole("combobox")).toHaveAccessibleName("Microphone");
  await expect(page.getByRole("button", { name: "Done", exact: true })).toHaveCount(0);
  await checkScreen(page, "first draft");
  await expect(page.getByRole("button", { name: "Start call" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Finish setup" })).toBeInViewport({ ratio: 1 });
  await press(page, "Finish setup");
});
