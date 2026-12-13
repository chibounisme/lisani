import { expect, type Page, test } from "@playwright/test";
import { ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { stored } from "./features";
import { changeVoices, mockVoices, online, other, us } from "./voices";

test("a late voice list keeps the follow-up switch under the pointer", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await mockVoices(page, []);
  await openDesktop(page);
  await press(page, "Settings");
  await page.getByRole("switch", { name: "Larger text" }).check();
  await press(page, "Voice");
  const difficulty = page.getByRole("switch", { name: "Ask a harder follow-up" });
  await difficulty.hover();
  await changeVoices(page, [{ ...us, name: "Avery (English, United States, Enhanced)" }]);
  await expect(page.getByRole("button", { name: "Preview voice" })).toBeVisible();
  await page.mouse.down();
  await page.mouse.up();
  await expect(difficulty).toBeChecked();
});

test("a paid text conversation needs consent when only online voices are available", async ({
  page,
}) => {
  await mockVoices(page, [online, other]);
  await ready(page);
  await page.getByLabel("Conversation model").selectOption("gpt-6-luna");
  await press(page, "Start conversation");
  await expect(page.getByRole("dialog")).toContainText("No offline English voice");
  await press(page, "Cancel");
  expect(await stored(page, "conversationStarts")).toBeNull();
  await press(page, "Start conversation");
  await press(page, "Continue with text");
  await expect(page.getByRole("button", { name: "Type a reply" })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "utterances")).toBeNull();
});

test("a local text model needs a local voice for a spoken sample", async ({ page }) => {
  await mockVoices(page, []);
  await openDesktop(page, { firstRun: true });
  await page.getByLabel("Conversation partner", { exact: true }).selectOption("local");
  await page.getByLabel("Conversation model").selectOption("qwen3:4b-instruct");
  await press(page, "Test voice");
  await press(page, "Play sample");
  await expect(page.getByRole("alert")).toContainText("No offline English voice");
  expect(await stored(page, "conversationStarts")).toBeNull();
  await press(page, "Cancel");
  await page.getByText("Voice and conversation", { exact: true }).click();
  await page.getByLabel("Reply voice").selectOption("kokoro");
  await expect(page.getByText("API_LOG_LEVEL=WARNING")).toBeVisible();
});

async function testSystemVoice(page: Page) {
  await mockVoices(page, [online, other]);
  await openDesktop(page, { firstRun: true });
  await page.getByLabel("Conversation partner", { exact: true }).selectOption("openai");
  await page.getByLabel("Conversation model").selectOption("gpt-6-luna");
  await press(page, "Use key until I quit");
  await press(page, "Test voice");
  await press(page, "Run paid test");
}

test("a paid sample waits for an offline English voice and a new confirmation after failure", async ({
  page,
}) => {
  await testSystemVoice(page);
  await expect(page.getByRole("alert")).toContainText("No offline English voice");
  expect(await stored(page, "conversationStarts")).toBeNull();
  await changeVoices(page, [us]);
  await press(page, "Run paid test");
  await expect.poll(() => stored(page, "lastVoice")).toBe(us.voiceURI);
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("stopping while the voice list loads prevents a late paid request", async ({ page }) => {
  await testSystemVoice(page);
  await expect(page.getByRole("dialog")).toContainText("Checking for an offline English voice");
  await press(page, "Stop test");
  await changeVoices(page, [us]);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("a spoken sample must include audio to report success", async ({ page }) => {
  await openDesktop(page, { firstRun: true });
  await page.getByLabel("Conversation partner", { exact: true }).selectOption("local");
  await press(page, "Download voice");
  await page.evaluate(() => sessionStorage.setItem("conversationSilent", "yes"));
  await press(page, "Test voice");
  await press(page, "Play sample");
  await expect(page.getByRole("alert")).toContainText("The partner sent text without audio.");
  await expect(page.getByRole("dialog")).not.toContainText("Reply received");
  await page.evaluate(() => sessionStorage.removeItem("conversationSilent"));
  await press(page, "Play sample");
  await expect(page.getByRole("dialog")).toContainText("Reply received");
});
