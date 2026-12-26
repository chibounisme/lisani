import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, ready, reply } from "./conversation";
import { press } from "./desktop";
import { enlargeText, stored } from "./features";

function input(page: Page) {
  return page.getByRole("combobox", { name: "Microphone", exact: true });
}

test("an interrupted live input mutes without finishing or reopening the capture", async ({
  page,
}) => {
  await ready(page, {}, { interrupted: true });
  await begin(page);
  await expect.poll(() => stored(page, "canceled")).toBe("yes");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  await expect(page.getByRole("meter")).toHaveCount(0);
  expect(await stored(page, "micStarts")).toBe("1");
  expect(await stored(page, "finished")).toBeNull();
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("changing microphones pauses hands-free capture until unmute", async ({ page }) => {
  await ready(page);
  await begin(page);
  await expect(input(page)).toBeEnabled();
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(page.locator(".input-source")).toContainText("Built-in microphone");
  await expect(page.getByRole("button", { name: "Cancel recording" })).toHaveCount(0);
  await input(page).selectOption("usb");
  await expect(input(page)).toHaveValue("usb");
  await expect(page.locator(".input-source bdi")).toHaveText("USB microphone");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  await expect(page.getByRole("meter")).toHaveCount(0);
  expect(await stored(page, "switchRequested")).toBeNull();
  expect(await stored(page, "finished")).toBeNull();
  expect(await stored(page, "canceled")).toBe("yes");
  expect(await stored(page, "conversationReplies")).toBe("1");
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
  await expect(page.getByRole("alert")).toContainText("microphone is busy");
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
  await expect(page.getByRole("alert")).toContainText("microphone is busy");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  expect(await stored(page, "micStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("a delayed microphone opening cannot replace the new input", async ({ page }) => {
  await ready(page, {}, { delayed: "opening" });
  await begin(page);
  await expect.poll(() => stored(page, "micStarts")).toBe("1");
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

test("an unavailable default can be changed before retrying, without overwriting Settings", async ({
  page,
}) => {
  await ready(page, {}, { deviceBusy: true });
  await begin(page);
  await expect(page.getByRole("alert")).toContainText("busy");
  await input(page).selectOption("usb");
  expect(await stored(page, "micStarts")).toBeNull();
  await press(page, "Unmute");
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.locator(".input-source bdi")).toHaveText("USB microphone");
  await page.keyboard.press("Escape");
  await hangUp(page);
  await press(page, "Settings");
  await expect(page.getByRole("combobox", { name: "Default microphone" })).toHaveValue("");
});

test("a window Escape event after switching inputs drops only the take", async ({ page }) => {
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
  expect(await stored(page, "canceled")).toBe("yes");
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
  await expect(page.getByRole("heading", { name: "Does Tuesday work for you?" })).toBeVisible();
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
  await expect(page.getByRole("heading", { name: "Does Tuesday work for you?" })).toBeVisible();
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "micStarts")).toBe("1");
});
