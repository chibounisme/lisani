import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, ready, reply, signalReply } from "../support/conversation";
import { openDesktop, press } from "../support/desktop";
import { enlargeText } from "../support/features";
import { connect } from "../support/onboarding";
import { set, settle } from "../support/sessions";

async function checkScreen(page: Page, name: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const issues = violations.flatMap((v) => v.nodes.map((n) => [v.id, n.target, n.failureSummary]));
  expect.soft(issues, name).toEqual([]);
  const overflow = await page.evaluate(() =>
    [
      document.documentElement,
      ...document.querySelectorAll(
        "main, dialog[open], .setup-panel, .content, .library, .replay-scroll, .exchange, .spoken, .moment, .timeline-controls",
      ),
    ].some((el) => el.scrollWidth > el.clientWidth + 1),
  );
  expect.soft(overflow, name).toBe(false);
}

test("practice, history, stats and settings work from the keyboard in a small window", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  await press(page, "Settings");
  await enlargeText(page);
  await checkScreen(page, "Settings");
  for (const screen of ["History", "Stats", "Practice"]) {
    const button = page.getByRole("button", { name: screen, exact: true });
    await button.focus();
    await page.keyboard.press("Enter");
    await checkScreen(page, screen);
  }
  const start = page.getByRole("button", { name: "Start" });
  await expect(start).toBeInViewport({ ratio: 1 });
  await expect(start).toBeEnabled();
  await expect(page.getByRole("radio", { name: "Just talk" })).toBeChecked();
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

test("setup, call, timeline, replay and private reflection stay usable with enlarged text", async ({
  page,
}) => {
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
  await prompt.getByRole("button", { name: "End call", exact: true }).click();
  await expect(page.getByRole("region", { name: "Conversation timeline" })).toBeVisible();
  await settle(page);
  await checkScreen(page, "review timeline");
  const selected = page.locator('.exchange[data-speaker="you"] .spoken').first();
  await selected.press("Enter");
  await expect(page.locator(".moment-source .quotation")).toContainText("checkout");
  await checkScreen(page, "replay one moment");
  for (const [name, title] of [
    ["Correct transcript", "What was said?"],
    ["Private reflection", "How did speaking feel?"],
    ["Call details", "Call details"],
  ] as const) {
    const button = page.getByRole("button", { name, exact: true });
    await button.press("Enter");
    await expect(page.getByRole("dialog", { name: title })).toBeVisible();
    await checkScreen(page, title);
    await page.keyboard.press("Escape");
    await expect(button).toBeFocused();
    await expect(button).toBeInViewport({ ratio: 1 });
  }
  await page.keyboard.press("Escape");
  await expect(selected).toBeFocused();
  await expect(selected).toBeInViewport({ ratio: 1 });
});

test("Arabic call and review support mixed speech, dark appearance and keyboard replay", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await page.emulateMedia({ colorScheme: "dark" });
  await ready(page, {}, {}, { appLanguage: "ar" });
  await enlargeText(page);
  const phrase = "نجم نبعثلك التقرير vendredi à 10h؟";
  await set(page, "finalReading", phrase);
  await press(page, "ابدأ");
  await expect(page.getByRole("meter")).toBeVisible();
  await page.clock.runFor(1100);
  await signalReply(page);
  await expect(page.getByRole("group", { name: "أنت", exact: true })).toContainText(phrase);
  await checkScreen(page, "Arabic captions");
  await hangUp(page, "ar");
  const timeline = page.getByRole("region", { name: "المحادثة حسب التوقيت" });
  await expect(timeline).toBeVisible();
  await settle(page);
  await checkScreen(page, "Arabic timeline");
  const spoken = timeline.getByRole("button", { name: /التقرير vendredi/ });
  await spoken.press("Enter");
  await expect(page.locator(".moment-source .quotation")).toHaveText(phrase);
  await checkScreen(page, "Arabic replay");
  await press(page, "ملاحظة خاصة");
  await expect(page.getByRole("textbox", { name: "ملاحظة خاصة" })).toBeVisible();
  await checkScreen(page, "Arabic reflection");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(spoken).toBeFocused();
  await press(page, "العودة إلى السجل");
  await expect(page.locator(".library-open")).toHaveCount(1);
  await checkScreen(page, "Arabic history");
  await press(page, "الإحصاءات");
  await expect(page.locator(".library-stats")).toBeVisible();
  await checkScreen(page, "Arabic stats");
});

test("provider and key controls remain accessible", async ({ page }) => {
  await ready(page, { provider: "off" });
  await press(page, "Settings");
  await press(page, "Connect");
  await expect(page.getByRole("button", { name: "Disconnect" })).toBeEnabled();
  await checkScreen(page, "connected provider settings");
  await press(page, "Manage");
  await checkScreen(page, "key settings");
});

test("onboarding keeps the microphone and both final actions accessible at large text size", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page, { firstRun: true, micAccess: "prompt" });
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
  await expect(page.getByRole("heading", { name: "Connect to OpenAI" })).toBeFocused();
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
