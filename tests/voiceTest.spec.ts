import { expect, type Page, test } from "@playwright/test";
import { ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, enlargeText, stored } from "./features";

async function confirmLivePreview(page: Page) {
  await openDesktop(page);
  await press(page, "Settings");
  await press(page, "Providers");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Add key");
  await press(page, "Conversation");
  await press(page, "Test voice");
}

test("returning to Today stops the sample without sending the draft", async ({ page }) => {
  await openDesktop(page);
  const draft = page.getByRole("textbox", { name: "What do you want to say?" });
  await draft.fill("Reschedule a call.");
  await press(page, "Settings");
  await press(page, "Providers");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Add key");
  await press(page, "Conversation");
  await press(page, "Test voice");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Test voice" })).toBeFocused();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await page.evaluate(() => sessionStorage.setItem("conversationDelay", "reply"));
  await press(page, "Test voice");
  await press(page, "Run paid test");
  await expect.poll(() => stored(page, "conversationState")).toBe("waiting");
  await press(page, "Today");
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
  await ready(page, { provider: "off" });
  await press(page, "Set up AI partner");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await page.getByText(/Voice and practice/).click();
  await page.evaluate(() => sessionStorage.setItem("conversationDelay", "reply"));
  await press(page, "Test voice");
  await press(page, "Run paid test");
  await expect.poll(() => stored(page, "conversationState")).toBe("waiting");
  const start = page.getByRole("button", { name: "Start conversation" });
  await expect(start).toHaveCount(0);
  await page.getByLabel("Partner voice").selectOption("gleam");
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
  await confirmLivePreview(page);
  await command(page, "shortcuts");
  await expect(page.getByRole("heading", { name: "Keyboard shortcuts" })).toBeVisible();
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
  await press(page, "Providers");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Add key");
  await press(page, "Conversation");
  await page.evaluate(() => sessionStorage.setItem("conversationSilent", "yes"));
  await press(page, "Test voice");
  await press(page, "Run paid test");
  await expect(page.getByRole("alert")).toContainText("The partner sent text without audio.");
  await expect(page.getByRole("region", { name: "Test OpenAI" })).not.toContainText(
    "Reply received",
  );
  await page.evaluate(() => {
    sessionStorage.removeItem("conversationSilent");
    sessionStorage.setItem("conversationText", "مرحبًا يا Mira!");
  });
  await press(page, "Run paid test");
  await expect(page.getByRole("region", { name: "Test OpenAI" })).toContainText("Reply received");
  await expect(page.getByText("مرحبًا يا Mira!")).toHaveAttribute("dir", "auto");
  await expect(page.getByRole("button", { name: "Close sample" })).toBeInViewport();
  expect(await page.getByRole("main").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(
    true,
  );
});
