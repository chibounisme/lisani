import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { begin, ready, reply } from "./conversation";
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
  for (const screen of ["General", "AI settings", "Conversation", "Progress", "Practice"]) {
    const button = page.getByRole("button", { name: screen, exact: true });
    await button.focus();
    await page.keyboard.press("Enter");
    await checkScreen(page, screen);
  }
  const start = page.getByRole("button", { name: "Start" });
  await expect(start).toBeInViewport({ ratio: 1 });
  await expect(start).toBeDisabled();
  const choice = page.getByRole("radio", { name: "Order a coffee" });
  await choice.focus();
  await page.keyboard.press("Space");
  await expect(choice).toBeChecked();
  await checkScreen(page, "scenario selection");
  await start.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await checkScreen(page, "connection prompt");
  await press(page, "Connect");
  await expect(start).toBeEnabled();
  await checkScreen(page, "connected provider");
  await page.keyboard.press("Escape");
  await expect(choice).toBeFocused();
});

test("setup, speech, review and finish stay usable with enlarged text", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page);
  await enlargeText(page);
  await checkScreen(page, "scenario");
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await press(page, "Mute");
  await expect(page.getByRole("meter")).toHaveCount(0);
  await checkScreen(page, "muted");
  await press(page, "Unmute");
  await expect(page.getByRole("meter")).toBeVisible();
  await checkScreen(page, "live");
  await reply(page);
  const hangup = page.getByRole("button", { name: "End call" });
  await expect(hangup).toBeInViewport({ ratio: 1 });
  await checkScreen(page, "end conversation");
  await hangup.click();
  const prompt = page.getByRole("dialog", { name: "End this call?" });
  await expect(prompt.getByRole("button", { name: "Cancel" })).toBeFocused();
  await checkScreen(page, "hang-up confirmation");
  await prompt.getByRole("button", { name: "Get feedback" }).click();
  await expect(page.getByRole("region", { name: "Partner feedback" })).toBeVisible();
  await checkScreen(page, "review");
  const button = page.getByRole("button", { name: "Finish", exact: true });
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Save practice" })).toBeVisible();
  await checkScreen(page, "finish");
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  await expect(button).toBeInViewport({ ratio: 1 });
});

test("usage, updated model, and key controls remain accessible", async ({ page }) => {
  await ready(page, { provider: "off" });
  await press(page, "Settings");
  await press(page, "AI settings");
  await press(page, "Connect");
  await expect(page.getByRole("button", { name: "Disconnect" })).toBeEnabled();
  await checkScreen(page, "connected provider settings");
  await press(page, "Conversation");
  await checkScreen(page, "model");
  await press(page, "Test voice");
  await checkScreen(page, "paid preview");
  await press(page, "Cancel");
  await press(page, "AI settings");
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
  await expect(page.getByRole("button", { name: "Back", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await press(page, "Get started");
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
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await checkScreen(page, "microphone check");
  await expect(page.getByRole("button", { name: "Start call" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Done" })).toBeInViewport({ ratio: 1 });
  await press(page, "Done");
});
