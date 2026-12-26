import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, ready } from "./conversation";
import { press } from "./desktop";
import { enlargeText, stored } from "./features";

function input(page: Page) {
  return page.getByRole("combobox", { name: "Microphone", exact: true });
}

test("an interrupted live input mutes without finishing or reopening the capture", async ({
  page,
}) => {
  await ready(page, { mode: "natural" }, { interrupted: true });
  await begin(page);
  await expect.poll(() => stored(page, "canceled")).toBe("yes");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  await expect(page.getByRole("meter")).toHaveCount(0);
  expect(await stored(page, "micStarts")).toBe("1");
  expect(await stored(page, "finished")).toBeNull();
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("changing microphones during a manual turn keeps one take until Send", async ({ page }) => {
  await ready(page);
  await begin(page);
  await expect(input(page)).toBeEnabled();
  await press(page, "Record");
  await expect(page.locator(".input-source")).toContainText("Built-in microphone");
  await expect(page.getByText(/^(Listening|Recording|Cancel recording)$/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cancel recording" })).toHaveCount(0);
  await expect(page.getByRole("meter")).toBeVisible();
  await input(page).selectOption("usb");
  await expect(input(page)).toHaveValue("usb");
  await expect(page.locator(".input-source bdi")).toHaveText("USB microphone");
  expect(await stored(page, "switchRequested")).toBe("usb");
  expect(await stored(page, "finished")).toBeNull();
  expect(await stored(page, "canceled")).toBeNull();
  expect(await stored(page, "conversationReplies")).toBe("1");
  await press(page, "Send");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  await expect(input(page)).toHaveValue("usb");
  expect(await stored(page, "conversationReplies")).toBe("2");
});

test("a failed switch leaves the previous input and recording active", async ({ page }) => {
  await ready(page);
  await begin(page);
  await press(page, "Record");
  await page.evaluate(() => sessionStorage.setItem("failSwitch", "1"));
  await input(page).selectOption("usb");
  await expect(page.getByRole("alert")).toContainText("microphone is busy");
  await expect(input(page)).toHaveValue("");
  await expect(page.locator(".input-source bdi")).toHaveText("Built-in microphone");
  expect(await stored(page, "micStarts")).toBe("1");
  await page.evaluate(() => sessionStorage.removeItem("failSwitch"));
  await input(page).selectOption("usb");
  await expect(input(page)).toHaveValue("usb");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Record" })).toBeEnabled();
  expect(await stored(page, "canceled")).toBe("yes");
  expect(await stored(page, "conversationReplies")).toBe("1");
});

for (const action of ["cancel", "finish"]) {
  test(`a late microphone switch after ${action} cannot change the next take`, async ({ page }) => {
    await ready(page);
    await begin(page);
    await press(page, "Record");
    await page.evaluate(() => sessionStorage.setItem("slowSwitch", "1"));
    await input(page).selectOption("usb");
    await expect.poll(() => stored(page, "switchRequested")).toBe("usb");
    await expect(input(page)).toBeDisabled();
    if (action === "cancel") await page.keyboard.press("Escape");
    else await press(page, "Send");
    await press(page, "Record");
    await expect(page.getByRole("meter")).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event("complete-switch")));
    await expect(input(page)).toHaveValue("");
    await expect(input(page)).toBeEnabled();
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(await stored(page, "micStarts")).toBe("2");
    expect(await stored(page, "conversationReplies")).toBe(action === "cancel" ? "1" : "2");
    await page.keyboard.press("Escape");
  });
}

test("an unavailable default can be changed before retrying, without overwriting Settings", async ({
  page,
}) => {
  await ready(page, {}, { deviceBusy: true });
  await begin(page);
  await press(page, "Record");
  await expect(page.getByRole("alert")).toContainText("busy");
  await input(page).selectOption("usb");
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await stored(page, "micStarts")).toBeNull();
  await press(page, "Record");
  await expect(page.locator(".input-source bdi")).toHaveText("USB microphone");
  await page.keyboard.press("Escape");
  await hangUp(page);
  await press(page, "Settings");
  await expect(input(page)).toHaveValue("");
});

test("a window Escape event after switching inputs drops only the take", async ({ page }) => {
  await ready(page);
  await begin(page);
  await press(page, "Record");
  await input(page).selectOption("usb");
  await expect(page.locator(".input-source bdi")).toHaveText("USB microphone");
  await page.evaluate(() =>
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })),
  );
  await expect(page.getByRole("button", { name: "Record" })).toBeEnabled();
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
  await press(page, "Done");
  await expect(page.getByRole("heading", { name: "Does Tuesday work for you?" })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "micStarts")).toBeNull();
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
  await press(page, "Done");
  await expect(page.getByRole("heading", { name: "Does Tuesday work for you?" })).toBeVisible();
  expect(await stored(page, "micStarts")).toBeNull();
});
