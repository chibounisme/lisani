import { expect, type Page, test } from "@playwright/test";
import { ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, stored } from "./features";
import { changeVoices, mockVoices, online, other, us } from "./voices";

async function testSystemVoice(page: Page) {
  await mockVoices(page, [online, other]);
  await openDesktop(page);
  await press(page, "Settings");
  await press(page, "Conversation");
  await page.getByLabel("Conversation partner", { exact: true }).selectOption("openai");
  await page.getByLabel("Model and voice").click();
  await page.getByLabel("Conversation model").selectOption("gpt-6-luna");
  await press(page, "Add key");
  await press(page, "Test voice");
  await press(page, "Run paid test");
}

test("a paid sample waits for an installed English voice and a new confirmation after failure", async ({
  page,
}) => {
  await testSystemVoice(page);
  await expect(page.getByRole("alert")).toContainText("Install an English voice first");
  expect(await stored(page, "conversationStarts")).toBeNull();
  await changeVoices(page, [us]);
  await press(page, "Run paid test");
  await expect.poll(() => stored(page, "lastVoice")).toBe(us.voiceURI);
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("stopping while the voice list loads prevents a late paid request", async ({ page }) => {
  await testSystemVoice(page);
  await expect(page.getByRole("region", { name: "Test OpenAI" })).toContainText(
    "Checking for an English voice",
  );
  await press(page, "Stop test");
  await changeVoices(page, [us]);
  await expect(page.getByRole("region", { name: "Test OpenAI" })).toHaveCount(0);
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("closing Model and voice while checking voices discards the confirmation", async ({
  page,
}) => {
  await testSystemVoice(page);
  await expect(page.getByRole("region", { name: "Test OpenAI" })).toContainText(
    "Checking for an English voice",
  );
  await page.getByLabel("Model and voice").click();
  await changeVoices(page, [us]);
  await page.getByLabel("Model and voice").click();
  await expect(page.getByRole("button", { name: "Test voice" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("returning to Today stops the sample without sending the draft", async ({ page }) => {
  await openDesktop(page);
  const draft = page.getByRole("textbox", { name: "What do you want to say?" });
  await draft.fill("Reschedule a call.");
  await press(page, "Set up AI partner");
  await page.getByLabel("Conversation partner", { exact: true }).selectOption("openai");
  await press(page, "Add key");
  await page.getByLabel("Model and voice").click();
  await press(page, "Test voice");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Test voice" })).toBeFocused();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await page.evaluate(() => sessionStorage.setItem("conversationDelay", "reply"));
  await press(page, "Test voice");
  await press(page, "Run paid test");
  await expect.poll(() => stored(page, "conversationState")).toBe("waiting");
  await press(page, "Back to Today");
  await expect(draft).toBeFocused();
  await expect(draft).toHaveValue("Reschedule a call.");
  await expect.poll(() => stored(page, "conversationEnds")).toBe("1");
  await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await stored(page, "sceneShared")).toBe("null");
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "micStarts")).toBeNull();
});

test("a voice change stops the sample, and a late reply cannot replace a new confirmation", async ({
  page,
}) => {
  await ready(page);
  await press(page, "OpenAI settings");
  await page.getByLabel("Model and voice").click();
  await page.evaluate(() => sessionStorage.setItem("conversationDelay", "reply"));
  await press(page, "Test voice");
  await press(page, "Run paid test");
  await expect.poll(() => stored(page, "conversationState")).toBe("waiting");
  const start = page.getByRole("button", { name: "Start conversation" });
  await expect(start).toHaveCount(0);
  await page.getByLabel("Partner voice").selectOption("cedar");
  await expect(start).toHaveCount(0);
  await expect.poll(() => stored(page, "conversationEnds")).toBe("1");
  await press(page, "Test voice");
  await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
  await expect(page.getByRole("button", { name: "Run paid test" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await press(page, "Done");
  await expect(start).toBeEnabled();
  expect(await stored(page, "conversationStarts")).toBe("1");
});

test("returning from shortcuts never resumes a cancelled voice test", async ({ page }) => {
  await testSystemVoice(page);
  await command(page, "shortcuts");
  await expect(page.getByRole("heading", { name: "Keyboard shortcuts" })).toBeVisible();
  await changeVoices(page, [us]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Test voice" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("switching models while checking a local voice needs a new confirmation", async ({ page }) => {
  await mockVoices(page, [online, other]);
  await ready(page, { openai: "gpt-6-luna" });
  await press(page, "OpenAI settings");
  await page.getByLabel("Model and voice").click();
  await press(page, "Test voice");
  await press(page, "Run paid test");
  await page.getByLabel("Conversation model").selectOption("gpt-realtime-2.1");
  await changeVoices(page, [us]);
  await expect(page.getByRole("button", { name: "Run paid test" })).toHaveCount(0);
  await press(page, "Test voice");
  await expect(page.getByRole("region", { name: "Test OpenAI" })).toContainText(
    "GPT-Realtime 2.1 will ask",
  );
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("a spoken sample must include audio to report success", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  await press(page, "Settings");
  await page.getByRole("switch", { name: "Larger text" }).check();
  await page.evaluate(() => {
    document.documentElement.dir = "rtl";
  });
  await press(page, "Conversation");
  await page.getByLabel("Conversation partner", { exact: true }).selectOption("openai");
  await press(page, "Add key");
  await page.getByLabel("Model and voice").click();
  await page.evaluate(() => sessionStorage.setItem("conversationSilent", "yes"));
  await press(page, "Test voice");
  await press(page, "Run paid test");
  await expect(page.getByRole("alert")).toContainText("The partner sent text without audio.");
  await expect(page.getByRole("region", { name: "Test OpenAI" })).not.toContainText(
    "Reply received",
  );
  await page.evaluate(() => {
    sessionStorage.removeItem("conversationSilent");
    sessionStorage.setItem("conversationText", "هل يناسبك Tuesday؟");
  });
  await press(page, "Run paid test");
  await expect(page.getByRole("region", { name: "Test OpenAI" })).toContainText("Reply received");
  await expect(page.getByText("هل يناسبك Tuesday؟")).toHaveAttribute("dir", "auto");
  await expect(page.getByRole("button", { name: "Close sample" })).toBeInViewport();
  expect(await page.getByRole("main").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(
    true,
  );
});
