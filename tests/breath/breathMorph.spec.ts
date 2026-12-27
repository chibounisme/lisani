import { expect, type Page, test } from "@playwright/test";
import { cover, waveFrame } from "../support/breathWave";
import { openDesktop, press } from "../support/desktop";
import { command, enlargeText } from "../support/features";

async function start(page: Page, reducedMotion: "reduce" | "no-preference") {
  const time = Date.now();
  await page.clock.install({ time });
  await page.emulateMedia({ reducedMotion });
  await openDesktop(page);
  await press(page, "Breathing");
  await page.evaluate(() => document.activeViewTransition?.finished);
  await page.clock.pauseAt(time + 10_000);
  await press(page, "Start");
  await expect(page.getByRole("timer", { name: "Starts in" })).toHaveText("4");
  return page.locator(".breath-wave [role=timer][aria-label='Starts in']");
}

test("the ring remains in place between the countdown and first full inhale", async ({ page }) => {
  const digits = await start(page, "no-preference");
  const ring = page.locator(".breath-wave");
  const before = await ring.boundingBox();
  await page.clock.fastForward(3999);
  await expect(digits).toHaveText("1");
  await page.clock.runFor(1);
  await expect(page.getByRole("heading")).toHaveText("Breathe in");
  await expect(digits).toBeHidden();
  expect((await ring.boundingBox())?.width).toBe(before?.width);
  const count = page.getByRole("timer", { name: "Breath remaining" });
  await expect(count).toHaveText("4s");
  await expect(page.getByRole("timer", { name: "Time remaining" })).toHaveText("0:56");
  await page.clock.fastForward(999);
  await expect(count).toHaveText("4s");
  await page.clock.runFor(1);
  await expect(count).toHaveText("3s");
  await page.clock.fastForward(3_000);
  await expect(page.getByRole("heading")).toHaveText("Breathe out");
  const expanded = await waveFrame(page);
  await page.clock.fastForward(4_000);
  await expect(page.getByRole("heading")).toHaveText("Breathe in");
  expect((await waveFrame(page)).radius).toBeLessThan(expanded.radius - 0.08);
  await expect(digits).toBeHidden();
});

test("Escape as the ring opens cancels the first inhale", async ({ page }) => {
  await start(page, "no-preference");
  await page.clock.fastForward(3_850);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Breathing" })).toBeFocused();
  await page.clock.fastForward(1_000);
  await expect(page.getByRole("timer")).toHaveCount(0);
});

test("a quick restart continues from the wave left by Stop", async ({ page }) => {
  await start(page, "no-preference");
  await page.clock.fastForward(8_000);
  await press(page, "Pause");
  const full = await waveFrame(page);
  await press(page, "Stop");
  expect(await waveFrame(page)).toEqual(full);
  await page.clock.runFor(160);
  const returning = await waveFrame(page);
  expect(returning.radius).toBeLessThan(full.radius);
  await press(page, "Start");
  expect(await waveFrame(page)).toEqual(returning);
  await page.clock.fastForward(4_000);
  await expect(page.getByRole("heading")).toHaveText("Breathe in");
  expect((await waveFrame(page)).radius).toBeLessThan(full.radius - 0.08);
});

test("reduced motion goes straight from the countdown to the still wave", async ({ page }) => {
  const thread = await start(page, "reduce");
  const still = await waveFrame(page);
  await page.clock.fastForward(4_000);
  await expect(page.getByRole("heading")).toHaveText("Breathe in");
  expect(await waveFrame(page)).toEqual(still);
  await expect(thread).toBeHidden();
  const wave = page.locator(".breath-wave");
  await expect(wave).toBeVisible();
  await expect(wave).toHaveCSS("opacity", "1");
  expect(await wave.evaluate((element) => element.getAnimations({ subtree: true }).length)).toBe(0);
});

test("a covered guide crosses the countdown without replaying the ring on return", async ({
  page,
}) => {
  const thread = await start(page, "no-preference");
  await cover(page, true);
  await page.clock.runFor(4_000);
  await expect(page.getByRole("heading")).toHaveText("Breathe in");
  await expect(thread).toBeHidden();
  await page.clock.fastForward(2_000);
  await cover(page, false);
  await expect(page.getByRole("timer", { name: "Time remaining" })).toHaveText("0:54");
  await expect(thread).toBeHidden();
  await press(page, "Stop");
  await expect(page.getByRole("heading", { name: "Breathing" })).toBeFocused();
});

for (const collapsed of [false, true]) {
  test(`one ring follows the pane through Start, Stop and Again with sidebar ${collapsed ? "closed" : "open"}`, async ({
    page,
  }) => {
    const time = Date.now();
    await page.setViewportSize({ width: 760, height: 580 });
    await page.clock.install({ time });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await openDesktop(page);
    await enlargeText(page);
    if (collapsed) await press(page, "Hide sidebar");
    await command(page, "breath");
    const ring = page.locator(".breath-wave canvas");
    await expect(ring).toBeVisible();
    await page.evaluate(() => document.activeViewTransition?.finished);
    await page.clock.pauseAt(time + 10_000);
    const canvas = await ring.evaluateHandle((el) => el);
    const frame = await ring.boundingBox();
    if (!frame) throw new Error("Missing ring");
    const setupX = collapsed ? 380 : 455;
    expect(frame.x + frame.width / 2).toBeCloseTo(setupX, 1);
    async function centered(x: number) {
      await page.locator(".shell").evaluate(async (shell) => {
        await Promise.all(shell.getAnimations().map((animation) => animation.finished));
      });
      expect(await canvas.evaluate((el) => el.isConnected)).toBe(true);
      const box = await ring.boundingBox();
      if (!box || !frame) throw new Error("Missing ring");
      expect(box.x + box.width / 2).toBeCloseTo(x, 1);
      expect(box).toMatchObject({ width: frame.width, height: frame.height, y: frame.y });
      expect(await page.evaluate(() => !!document.activeViewTransition)).toBe(false);
    }
    const play = page.getByRole("button", { name: "Start", exact: true });
    const playBox = await play.boundingBox();
    expect(playBox).toMatchObject({ width: 64, height: 64 });
    await play.click();
    await centered(380);
    const stop = page.getByRole("button", { name: "Stop" });
    const stopBox = await stop.boundingBox();
    if (!stopBox) throw new Error("Missing Stop");
    expect(stopBox.height).toBeGreaterThanOrEqual(44);
    await page.clock.fastForward(4_000);
    await centered(380);
    const pause = page.getByRole("button", { name: "Pause" });
    const pauseBox = await pause.boundingBox();
    if (!pauseBox) throw new Error("Missing Pause");
    expect(pauseBox).toMatchObject({ width: 52, height: 52 });
    expect(pauseBox.x + pauseBox.width / 2).toBeCloseTo(stopBox.x + stopBox.width / 2);
    expect(pauseBox.y + pauseBox.height).toBeLessThanOrEqual(stopBox.y);
    await pause.click();
    await centered(380);
    expect(await stop.boundingBox()).toEqual(stopBox);
    expect(await page.getByRole("button", { name: "Resume" }).boundingBox()).toEqual(pauseBox);
    await stop.click();
    await expect(play).toBeVisible();
    await centered(setupX);
    await play.click();
    await page.clock.fastForward(60_000);
    const again = page.getByRole("button", { name: "Again" });
    await expect(again).toBeFocused();
    await centered(setupX);
    expect(await again.boundingBox()).toEqual(playBox);
    await again.click();
    await centered(380);
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("button", { name: collapsed ? "Show sidebar" : "Breathing" }),
    ).toBeFocused();
  });
}

test("a covered five-minute session ends on the last complete exhale", async ({ page }) => {
  const time = Date.now();
  await page.clock.install({ time });
  await openDesktop(page);
  await page.clock.pauseAt(time + 10_000);
  await press(page, "Breathing");
  await press(page, "5 minutes");
  await press(page, "Start");
  await cover(page, true);
  await page.clock.runFor(4_000);
  await expect(page.getByRole("timer", { name: "Time remaining" })).toHaveText("4:56");
  await page.clock.fastForward(295_999);
  await expect(page.getByRole("button", { name: "Again" })).toHaveCount(0);
  await page.clock.runFor(1);
  await expect(page.getByRole("button", { name: "Again" })).toBeFocused();
  await cover(page, false);
  await expect(page.getByRole("timer")).toHaveCount(0);
  await press(page, "1 minute");
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
});
