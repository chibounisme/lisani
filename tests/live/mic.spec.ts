import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, ready, reply } from "../support/conversation";
import { press } from "../support/desktop";
import { enlargeText, stored } from "../support/features";

function input(page: Page) {
  return page.getByRole("combobox", { name: "Microphone", exact: true });
}

test("an interrupted live input mutes without finishing or reopening the capture", async ({
  page,
}) => {
  await ready(page, {}, { interrupted: true });
  await begin(page);
  await expect.poll(() => stored(page, "micStops")).toBe("1");
  await expect(page.getByRole("alert")).toContainText("Check the microphone");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  await expect(page.getByRole("meter")).toHaveCount(0);
  expect(await stored(page, "micStarts")).toBe("1");
  expect(await stored(page, "finished")).toBeNull();
  expect(await stored(page, "conversationReplies")).toBe("1");
  await hangUp(page);
  await expect(page.getByRole("region", { name: "Conversation timeline" })).toBeVisible();
});

test("changing microphones pauses hands-free capture until unmute", async ({ page }) => {
  await ready(page);
  await begin(page);
  await expect(input(page)).toBeEnabled();
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(page.locator(".input-source")).toContainText("Built-in microphone");
  await expect(page.getByRole("button", { name: "Cancel recording" })).toHaveCount(0);
  await page.evaluate(() => sessionStorage.setItem("signal", "silent"));
  await page.clock.runFor(300);
  await input(page).selectOption("usb");
  await page.clock.fastForward(4_500);
  await expect(page.getByText(/Sending in/)).toHaveCount(0);
  await expect(input(page)).toHaveValue("usb");
  await expect(page.locator(".input-source bdi")).toHaveText("USB microphone");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  await expect(page.getByRole("meter")).toHaveCount(0);
  expect(await stored(page, "finished")).toBeNull();
  expect(await stored(page, "micStops")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("1");
  await page.evaluate(() => sessionStorage.removeItem("signal"));
  await press(page, "Unmute");
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "micStarts")).toBe("2");
  await reply(page);
  await expect(input(page)).toHaveValue("usb");
  await expect(page.locator(".input-source bdi")).toHaveText("USB microphone");
  expect(await stored(page, "conversationReplies")).toBe("2");
});

test("a busy input stays muted until the user chooses a working microphone and unmutes", async ({
  page,
}) => {
  await ready(page, {}, { deviceBusy: true });
  await begin(page);
  await expect(page.getByRole("alert")).toContainText("Check the microphone");
  await expect(input(page)).toHaveValue("");
  await expect(page.locator(".input-source bdi")).toHaveText("Built-in microphone");
  expect(await stored(page, "micStarts")).toBeNull();
  await input(page).selectOption("usb");
  await expect(input(page)).toHaveValue("usb");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  await press(page, "Unmute");
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await input(page).selectOption("internal");
  await press(page, "Unmute");
  await expect(page.getByRole("alert")).toContainText("Check the microphone");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  expect(await stored(page, "micStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("1");
  await hangUp(page);
  await expect(page.getByRole("region", { name: "Conversation timeline" })).toBeVisible();
});

test("a delayed microphone opening cannot replace the new input", async ({ page }) => {
  await ready(page, {}, { delayed: "opening" });
  await press(page, "Start");
  await expect.poll(() => stored(page, "micStarts")).toBe("1");
  await page.keyboard.press("Escape");
  await input(page).selectOption("usb");
  await expect.poll(() => stored(page, "canceled")).toBe("yes");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  await press(page, "Unmute");
  await expect.poll(() => stored(page, "micStarts")).toBe("2");
  await page.evaluate(() => window.dispatchEvent(new Event("allow-opening")));
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(input(page)).toHaveValue("usb");
  await expect(page.locator(".input-source bdi")).toHaveText("USB microphone");
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await stored(page, "conversationReplies")).toBe("1");
  expect(await stored(page, "finished")).toBeNull();
});

test("a window Escape event after switching inputs mutes without ending the call", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await input(page).selectOption("usb");
  await press(page, "Unmute");
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(page.locator(".input-source bdi")).toHaveText("USB microphone");
  await page.evaluate(() =>
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })),
  );
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("meter")).toHaveCount(0);
  expect(await stored(page, "micStops")).toBe("2");
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("a preset waits for permission and a separate start", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page, {}, { micAccess: "prompt" });
  await enlargeText(page);
  await page.locator("html").evaluate((root) => root.setAttribute("dir", "rtl"));
  await press(page, "Start");
  const panel = page.getByRole("dialog", { name: "Check your microphone" });
  const buttons = panel.locator(".actions").getByRole("button");
  await expect(buttons).toHaveText(["Cancel", "Allow microphone"]);
  await expect(buttons.first()).toBeFocused();
  await expect(buttons.first()).toBeInViewport({ ratio: 1 });
  await press(page, "Allow microphone");
  await expect(buttons).toHaveText(["Cancel", "Done"]);
  await expect(buttons.first()).toBeInViewport({ ratio: 1 });
  await expect(buttons.last()).toBeInViewport({ ratio: 1 });
  expect(await stored(page, "conversationStarts")).toBeNull();
  expect(await stored(page, "micStarts")).toBeNull();
  await press(page, "Done");
  await expect(page.locator(".live-caption p").first()).toHaveText("Does Tuesday work for you?");
  expect(await stored(page, "conversationStarts")).toBe("1");
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "micStarts")).toBe("1");
});

test("an unplugged input blocks a paid opening, even after cancelling the check", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("connected", "no"));
  await ready(page, {}, { micAccess: "unknown" });
  const start = page.getByRole("button", { name: "Start" });
  await start.click();
  await expect(page.getByRole("alert")).toContainText("No microphone found");
  await expect(page.getByRole("button", { name: "Done", exact: true })).toBeDisabled();
  await expect(start).toBeHidden();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await press(page, "Cancel");
  await expect(page.getByRole("radio", { checked: true })).toBeFocused();
  await start.click();
  await page.evaluate(() => sessionStorage.removeItem("connected"));
  await press(page, "Check again");
  expect(await stored(page, "conversationStarts")).toBeNull();
  expect(await stored(page, "micStarts")).toBeNull();
  await press(page, "Done");
  await expect(page.locator(".live-caption p").first()).toHaveText("Does Tuesday work for you?");
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "micStarts")).toBe("1");
});
