import { expect, test } from "@playwright/test";
import { begin, ready } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";

for (const dir of ["ltr", "rtl"]) {
  test(`the prompt, microphone, waveform and caption share one center in ${dir}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.setViewportSize({ width: 760, height: 580 });
    await ready(page);
    await page.evaluate((direction) => {
      document.documentElement.dir = direction;
      document.documentElement.classList.add("large");
      sessionStorage.setItem("deviceName", "Studio microphone — ".repeat(16));
      sessionStorage.setItem("readingDraft", "صباح الخميس مناسب لي. Is ten o’clock available?");
    }, dir);
    await begin(page);
    const source = page.getByRole("combobox", { name: "Microphone" });
    await source.selectOption("usb");
    await expect(page.locator(".input-source bdi")).toHaveText(/Studio microphone/);
    await expect(page.locator(".input-source bdi")).toHaveCSS("text-overflow", "ellipsis");
    const record = page.locator(".record-button");
    const readyBox = await record.boundingBox();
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
    const activeBox = await record.boundingBox();
    expect(Math.abs((activeBox?.y ?? 0) - (readyBox?.y ?? 0))).toBeLessThan(2);
    await press(page, "Hide live transcript");
    await expect(words).toHaveCount(0);
    await expect(page.getByRole("meter")).toBeVisible();
    await press(page, "Show live transcript");
    await expect(words).toContainText("صباح");
    await page.keyboard.press("Escape");
    await expect(record).toHaveText("Start speaking");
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
  await press(page, "Done speaking");
  await expect.poll(() => stored(page, "conversationReplies")).toBe("2");
});
