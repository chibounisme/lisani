import { expect, type Page, test } from "@playwright/test";
import { ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, enlargeText, stored } from "./features";

async function confirmLivePreview(page: Page) {
  await openDesktop(page);
  await press(page, "Settings");
  await press(page, "AI settings");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Add key");
  await press(page, "Conversation");
  await press(page, "Test voice");
}

test("returning to Practice stops the sample without sending the draft", async ({ page }) => {
  await openDesktop(page);
  const draft = page.getByRole("radio", { name: "Reschedule an appointment" });
  await draft.check();
  await press(page, "Settings");
  await press(page, "AI settings");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Add key");
  await press(page, "Conversation");
  await press(page, "Test voice");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Test voice" })).toBeFocused();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await page.evaluate(() => sessionStorage.setItem("conversationDelay", "reply"));
  await press(page, "Test voice");
  await press(page, "Play sample");
  await expect.poll(() => stored(page, "conversationState")).toBe("waiting");
  await command(page, "today");
  await expect(draft).toBeChecked();
  await expect.poll(() => stored(page, "conversationEnds")).toBe("1");
  await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await stored(page, "sceneShared")).toBe("null");
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "micStarts")).toBeNull();
});

test("stopping the sample allows a voice change, and a late reply cannot replace a new confirmation", async ({
  page,
}) => {
  await ready(page, { provider: "off" });
  await press(page, "Settings");
  await press(page, "AI settings");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Conversation");
  await page.evaluate(() => sessionStorage.setItem("conversationDelay", "reply"));
  await press(page, "Test voice");
  await press(page, "Play sample");
  await expect.poll(() => stored(page, "conversationState")).toBe("waiting");
  const start = page.getByRole("button", { name: "Start" });
  await expect(start).toHaveCount(0);
  await press(page, "Stop test");
  await page.getByLabel("Voice", { exact: true }).selectOption("gleam");
  await expect(start).toHaveCount(0);
  await expect.poll(() => stored(page, "conversationEnds")).toBe("1");
  await press(page, "Test voice");
  await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
  await expect(page.getByRole("button", { name: "Play sample" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await press(page, "Cancel");
  await press(page, "Practice");
  await expect(start).toBeEnabled();
  expect(await stored(page, "conversationStarts")).toBe("1");
});

test("returning from shortcuts never resumes a cancelled voice test", async ({ page }) => {
  await confirmLivePreview(page);
  await command(page, "shortcuts");
  await expect(page.getByRole("heading", { name: "Help" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Test voice" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("a spoken sample must include audio to report success", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  await press(page, "Settings");
  await enlargeText(page);
  await page.evaluate(() => {
    document.documentElement.dir = "rtl";
  });
  await press(page, "AI settings");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Add key");
  await press(page, "Conversation");
  await page.evaluate(() => sessionStorage.setItem("conversationSilent", "yes"));
  await press(page, "Test voice");
  await press(page, "Play sample");
  await expect(page.getByRole("alert")).toContainText("The partner sent text without audio.");
  await expect(page.getByRole("dialog", { name: "Voice sample" })).not.toContainText(
    "Reply received",
  );
  await page.evaluate(() => {
    sessionStorage.removeItem("conversationSilent");
    sessionStorage.setItem("conversationText", "مرحبًا يا Mira!");
  });
  await press(page, "Play sample");
  await expect(page.getByRole("dialog", { name: "Voice sample" })).toContainText("Reply received");
  await expect(page.getByText("مرحبًا يا Mira!")).toHaveAttribute("dir", "auto");
  await expect(page.getByRole("button", { name: "Done" })).toBeInViewport();
  expect(await page.getByRole("main").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(
    true,
  );
});
