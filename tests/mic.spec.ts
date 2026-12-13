import { expect, test } from "@playwright/test";
import { openDesktop, press, sample } from "./desktop";
import { command, stored } from "./features";

test("Tab reaches the sample transcript only when it needs scrolling", async ({ page }) => {
  await openDesktop(page, { firstRun: true });
  await page.evaluate(() =>
    sessionStorage.setItem("finalReading", "We can meet on Thursday. ".repeat(50)),
  );
  await sample(page);
  const text = page.getByText(/^We can meet on Thursday/);
  await expect(text).toHaveAttribute("tabindex", "0");
  await page.getByRole("button", { name: "Close sample" }).focus();
  await page.keyboard.press("Tab");
  await expect(text).toBeFocused();
  await page.keyboard.press("End");
  await expect.poll(() => text.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  await page.evaluate(() => sessionStorage.removeItem("finalReading"));
  await sample(page);
  await expect(page.getByText(/checkout is broken/)).toHaveAttribute("tabindex", "-1");
});

test("a late microphone opening cannot replace a failed stop or start another test", async ({
  page,
}) => {
  await openDesktop(page, { delayed: "opening", mac: true });
  await press(page, "Settings");
  await page.evaluate(() => sessionStorage.setItem("refuseClear", "yes"));
  await press(page, "Test microphone");
  await expect.poll(() => stored(page, "micStarts")).toBe("1");
  await press(page, "Stop test");
  await expect(page.getByRole("alert")).toContainText("Couldn’t close the microphone test.");
  await page.evaluate(() => window.dispatchEvent(new Event("allow-opening")));
  await expect(page.getByRole("meter")).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Microphone" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "About Lisani" })).toBeDisabled();
  await page.evaluate(() => sessionStorage.removeItem("refuseClear"));
  await page.getByRole("button", { name: "Retry close" }).press("Meta+Enter");
  await expect(page.getByText("Sample deleted on close.")).toBeVisible();
  expect(await stored(page, "studio")).toBe("idle");
  expect(await stored(page, "micStarts")).toBe("1");
});

test("failed sample release remains retryable after leaving General", async ({ page }) => {
  await openDesktop(page);
  await press(page, "Settings");
  await sample(page);
  await expect(page.getByRole("button", { name: "Close sample" })).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("refuseClear", "yes"));
  await press(page, "Voice");
  await expect(page.getByRole("alert")).toContainText("Couldn’t close the microphone test.");
  await page.evaluate(() => sessionStorage.removeItem("refuseClear"));
  await press(page, "Retry close");
  await expect.poll(() => stored(page, "studio")).toBe("idle");
  await press(page, "General");
  await expect(page.getByText("Sample deleted on close.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Close sample" })).toHaveCount(0);
});

test("a refused microphone session never clears another owner’s audio", async ({ page }) => {
  await openDesktop(page, { firstRun: true });
  await page.evaluate(() => sessionStorage.setItem("refuseBegin", "yes"));
  await press(page, "Test microphone");
  await expect(page.getByRole("alert")).toContainText("Audio is busy.");
  await expect(page.getByRole("button", { name: "Test microphone" })).toBeEnabled();
  expect(await stored(page, "studio")).toBeNull();
});

test("the inline microphone test blocks external dictation", async ({ page }) => {
  await openDesktop(page, { mac: true });
  await press(page, "Settings");
  await press(page, "Dictation settings");
  await page.getByRole("switch", { name: "Enable dictation" }).check();
  await press(page, "General");
  const input = page.getByRole("combobox", { name: "Microphone", exact: true });
  await input.selectOption("usb");
  await page.getByRole("button", { name: "Test microphone" }).press("Control+Enter");
  expect(await stored(page, "micStarts")).toBeNull();
  await page.getByRole("button", { name: "Test microphone" }).press("Meta+Enter");
  await expect(page.locator(".mic-level").getByText("USB microphone")).toBeVisible();
  await expect(input).toBeDisabled();
  await command(page, "dictate");
  await expect.poll(() => stored(page, "declined")).toBe("yes");
  await expect(page.getByRole("meter")).toHaveAttribute("value", "50");
  await page.evaluate(() => sessionStorage.setItem("signal", "silent"));
  await expect(page.getByRole("meter")).toHaveAttribute("value", "0");
  await expect(page.getByText("Listening", { exact: true })).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("signal", "clip"));
  await expect(page.getByText("Input too loud")).toBeVisible();
  await page.getByRole("button", { name: "Stop test" }).press("Meta+Enter");
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await expect(input).toHaveValue("usb");
  await press(page, "Voice");
  await expect.poll(() => stored(page, "studio")).toBe("idle");
  await press(page, "General");
  await expect(page.getByText(/checkout is broken/)).toHaveCount(0);
  await press(page, "Progress");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
});

test("leaving while the microphone opens cannot interrupt the next practice", async ({ page }) => {
  await openDesktop(page, { delayed: "opening" });
  await press(page, "Settings");
  await press(page, "Test microphone");
  await expect(page.getByText("Connecting microphone…")).toBeVisible();
  await press(page, "Today");
  await expect.poll(() => stored(page, "studio")).toBe("idle");
  await press(page, "Start practice");
  await page.evaluate(() => window.dispatchEvent(new Event("allow-opening")));
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
  expect(await stored(page, "studio")).toBe("busy");
});

test("quit clears a microphone test without saving it", async ({ page }) => {
  await openDesktop(page);
  await press(page, "Settings");
  await press(page, "Test microphone");
  await expect(page.getByRole("meter")).toBeVisible();
  await command(page, "quit");
  await expect.poll(() => stored(page, "studio")).toBe("quit");
  expect(await stored(page, "finished")).toBeNull();
});
