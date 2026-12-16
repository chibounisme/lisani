import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { stored } from "./features";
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
  await expect(page.getByRole("dialog")).toContainText("Checking for an English voice");
  await press(page, "Stop test");
  await changeVoices(page, [us]);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("a spoken sample must include audio to report success", async ({ page }) => {
  await openDesktop(page);
  await press(page, "Settings");
  await press(page, "Conversation");
  await page.getByLabel("Conversation partner", { exact: true }).selectOption("openai");
  await press(page, "Add key");
  await page.getByLabel("Model and voice").click();
  await page.evaluate(() => sessionStorage.setItem("conversationSilent", "yes"));
  await press(page, "Test voice");
  await press(page, "Run paid test");
  await expect(page.getByRole("alert")).toContainText("The partner sent text without audio.");
  await expect(page.getByRole("dialog")).not.toContainText("Reply received");
  await page.evaluate(() => sessionStorage.removeItem("conversationSilent"));
  await press(page, "Run paid test");
  await expect(page.getByRole("dialog")).toContainText("Reply received");
});
