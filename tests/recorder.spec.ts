import { expect, type Locator, test } from "@playwright/test";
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

test("a long prompt and scrolling captions leave the bottom controls in reach", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page, {}, { mac: true });
  await enlargeText(page);
  await page.evaluate(() => {
    sessionStorage.setItem("conversationText", "Does Tuesday work for you? ".repeat(40));
    sessionStorage.setItem("longDraft", "A later sentence.");
    sessionStorage.setItem("signal", "clip");
  });
  await press(page, "Start conversation");
  const start = page.getByRole("button", { name: "Start speaking" });
  const box = await bottomControl(start);
  await start.click();
  const stop = page.getByRole("button", { name: "Send reply" });
  await expect(page.getByRole("log")).toContainText("A later sentence.");
  await expect(page.getByText(/Input too loud/)).toBeInViewport({ ratio: 1 });
  expect(await bottomControl(stop)).toEqual(box);
  await press(page, "Hide live transcript");
  expect(await bottomControl(stop)).toEqual(box);
  await page.keyboard.press("Escape");
  expect(await stored(page, "conversationReplies")).toBe("1");
});

for (const dir of ["ltr", "rtl"]) {
  test(`the prompt, microphone, waveform and caption share one center in ${dir}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.setViewportSize({ width: 760, height: 580 });
    await ready(page);
    await enlargeText(page);
    await page.evaluate((direction) => {
      document.documentElement.dir = direction;
      sessionStorage.setItem("deviceName", "Studio microphone — ".repeat(16));
      sessionStorage.setItem("readingDraft", "صباح الخميس مناسب لي. Is ten o’clock available?");
    }, dir);
    await begin(page);
    const source = page.getByRole("combobox", { name: "Microphone" });
    await source.selectOption("usb");
    await expect(page.locator(".input-source bdi")).toHaveText(/Studio microphone/);
    await expect(page.locator(".input-source bdi")).toHaveCSS("text-overflow", "ellipsis");
    const record = page.locator(".record-button");
    const readyBox = await bottomControl(record);
    await record.click();
    const words = page.getByRole("log");
    await expect(words).toContainText("صباح");
    await expect(words).toHaveCSS("text-align", "center");
    await expect(words).toHaveCSS("direction", "rtl");
    for (const control of [
      page.getByRole("heading"),
      record,
      source,
      page.locator(".signal-bars"),
      words,
    ]) {
      await expect(control).toBeInViewport({ ratio: 1 });
      const box = await control.boundingBox();
      if (!box) throw Error("Missing recording control");
      expect(Math.abs(box.x + box.width / 2 - 380)).toBeLessThan(1);
    }
    expect(await bottomControl(record)).toEqual(readyBox);
    await press(page, "Hide live transcript");
    await expect(words).toHaveCount(0);
    await expect(page.getByRole("meter")).toBeVisible();
    await press(page, "Show live transcript");
    await expect(words).toContainText("صباح");
    await page.keyboard.press("Escape");
    await expect(record).toHaveAccessibleName("Start speaking");
    expect(await stored(page, "conversationReplies")).toBe("1");
  });
}
test("choosing a microphone disarms automatic sending for the current take", async ({ page }) => {
  const now = Date.now();
  await page.clock.install({ time: now });
  await ready(page, { mode: "natural", patience: 3 });
  await page.clock.pauseAt(now + 10000);
  await begin(page);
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
  await expect.poll(() => stored(page, "conversationReplies")).toBe("2");
});
