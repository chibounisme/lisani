import { expect, type Locator, type Page, test } from "@playwright/test";
import { begin, ready } from "./conversation";
import { press } from "./desktop";
import { enlargeText, stored } from "./features";

async function bottomControl(button: Locator) {
  await expect(button).toBeInViewport({ ratio: 1 });
  const box = await button.boundingBox();
  if (!box) throw Error("Missing call control");
  const gap = await button.evaluate((el) => innerHeight - el.getBoundingClientRect().bottom);
  expect(gap).toBeGreaterThanOrEqual(16);
  expect(gap).toBeLessThanOrEqual(40);
  expect(box.width).toBe(44);
  expect(box.height).toBe(44);
  await expect(button).toHaveText("");
  return box;
}

test("a mouse-started hold turn only advertises shortcuts that work", async ({ page }) => {
  await ready(page, { mode: "hold" }, { mac: true });
  await begin(page);
  await press(page, "Start speaking");
  const stop = page.getByRole("button", { name: "Send reply" });
  await expect(stop).toBeVisible();
  await page.keyboard.press("Meta+Enter");
  await expect(stop).toBeVisible();
  await expect(stop).not.toHaveAttribute("aria-keyshortcuts");
  await expect(stop).toHaveAttribute("title", "Send reply · Esc to discard");
  await stop.click();
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
});

test("the mic and stop square stay at the bottom across turns", async ({ page }) => {
  await ready(page);
  await begin(page);
  const start = page.getByRole("button", { name: "Start speaking" });
  const stop = page.getByRole("button", { name: "Send reply" });
  const position = await bottomControl(start);
  await start.press("Enter");
  await expect(stop).toBeFocused();
  await expect(stop.locator(".lucide-square")).toBeVisible();
  expect(await bottomControl(stop)).toEqual(position);
  await stop.press("Enter");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  expect(await bottomControl(start)).toEqual(position);
  await start.click();
  expect(await bottomControl(stop)).toEqual(position);
  await page.keyboard.press("Escape");
  expect(await bottomControl(start)).toEqual(position);
  expect(await stored(page, "conversationReplies")).toBe("2");
});

test("a long prompt and input warning leave the bottom controls in reach", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page, {}, { mac: true });
  await enlargeText(page);
  await page.evaluate(() => {
    sessionStorage.setItem("conversationText", "Does Tuesday work for you? ".repeat(40));
    sessionStorage.setItem("signal", "clip");
  });
  await press(page, "Start conversation");
  const start = page.getByRole("button", { name: "Start speaking" });
  const box = await bottomControl(start);
  await start.click();
  const stop = page.getByRole("button", { name: "Send reply" });
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(page.getByText(/Input too loud/)).toBeInViewport({ ratio: 1 });
  expect(await bottomControl(stop)).toEqual(box);
  await page.keyboard.press("Escape");
  expect(await stored(page, "conversationReplies")).toBe("1");
});

async function centeredControls(page: Page) {
  const row = page.locator(".call-controls");
  const offset = await row.getByRole("button").evaluateAll((buttons) => {
    const boxes = buttons.map((button) => button.getBoundingClientRect());
    const left = Math.min(...boxes.map((box) => box.left));
    const right = Math.max(...boxes.map((box) => box.right));
    return (left + right - innerWidth) / 2;
  });
  expect(Math.abs(offset)).toBeLessThan(1);
}

for (const dir of ["ltr", "rtl"]) {
  test(`the prompt, controls and waveform share one center in ${dir}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.setViewportSize({ width: 760, height: 580 });
    await ready(page, {}, { mac: true });
    await enlargeText(page);
    await page.evaluate((direction) => {
      document.documentElement.dir = direction;
      sessionStorage.setItem("deviceName", "Studio microphone — ".repeat(16));
      sessionStorage.setItem("conversationText", "صباح الخميس مناسب لي. Is ten o’clock available?");
    }, dir);
    await press(page, "Start conversation");
    await expect(page.getByRole("heading", { name: /صباح/ })).toBeVisible();
    const source = page.getByRole("combobox", { name: "Microphone" });
    await source.selectOption("usb");
    await expect(page.locator(".input-source bdi")).toHaveText(/Studio microphone/);
    await expect(page.locator(".input-source bdi")).toHaveCSS("text-overflow", "ellipsis");
    const record = page.locator(".record-button");
    const readyBox = await bottomControl(record);
    await centeredControls(page);
    await record.click();
    for (const control of [
      page.getByRole("heading"),
      page.locator(".call-controls"),
      source,
      page.locator(".signal-bars"),
    ]) {
      await expect(control).toBeInViewport({ ratio: 1 });
      const box = await control.boundingBox();
      if (!box) throw Error("Missing recording control");
      expect(Math.abs(box.x + box.width / 2 - 380)).toBeLessThan(1);
    }
    await centeredControls(page);
    await expect(page.locator(".camera-button")).toBeDisabled();
    expect(await bottomControl(record)).toEqual(readyBox);
    await expect(page.getByRole("meter")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(record).toHaveAccessibleName("Start speaking");
    expect(await stored(page, "conversationReplies")).toBe("1");
  });
}
test("choosing a microphone disarms automatic sending for the current take", async ({ page }) => {
  await page.clock.install();
  await ready(page, { mode: "natural", patience: 3 });
  await begin(page);
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
  const readyAt = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(readyAt + 10_000);
  await press(page, "Start speaking");
  await expect(page.getByRole("meter")).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("signal", "silent"));
  await page.clock.runFor(300);
  await expect(page.getByText(/Sending in/)).toBeVisible();
  const input = page.getByRole("combobox", { name: "Microphone" });
  await input.selectOption("usb");
  await expect(input).toHaveValue("usb");
  await page.clock.runFor(4500);
  await expect(page.getByText(/Sending in/)).toHaveCount(0);
  expect(await stored(page, "conversationReplies")).toBe("1");
  await press(page, "Send reply");
  await page.clock.resume();
  await expect.poll(() => stored(page, "conversationReplies")).toBe("2");
});
