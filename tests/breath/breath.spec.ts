import { expect, test } from "@playwright/test";
import { waveFrame } from "../support/breathWave";
import { begin, hangUp, ready } from "../support/conversation";
import { openDesktop, press } from "../support/desktop";
import { command, enlargeText, stored } from "../support/features";

test("Escape closes Breathing as soon as it opens from the menu", async ({ page }) => {
  await openDesktop(page);
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector(".breath-setup")) return;
      observer.disconnect();
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
      sessionStorage.setItem("escaped", "yes");
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  await command(page, "breath");
  await expect.poll(() => stored(page, "escaped")).toBe("yes");
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
});

test("leaving a break cancels the timer without starting a practice", async ({ page }) => {
  const time = Date.now();
  await page.clock.install({ time });
  await openDesktop(page, { denied: true });
  await page.clock.pauseAt(time + 10_000);
  for (const delay of [0, 2_000, 30_500]) {
    await press(page, "Breathing");
    await expect(page.getByRole("button", { name: "Start", exact: true })).toBeVisible();
    await expect(page.getByRole("timer")).toHaveCount(0);
    if (delay) {
      await press(page, "Start");
      await page.clock.fastForward(delay);
      await page.keyboard.press("Escape");
    } else {
      await page.keyboard.press("Escape");
    }
    await page.clock.fastForward(60_000);
    await expect(page.getByRole("button", { name: "Breathing" })).toBeVisible();
  }
  for (const key of ["micStarts", "studio", "conversationStarts", "preview", "speechPrompt"]) {
    expect(await stored(page, key), key).toBeNull();
  }
});

test("the idle wave moves, follows the selected pace and freezes on pause or reduced motion", async ({
  page,
}) => {
  const time = Date.now();
  await page.clock.install({ time });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openDesktop(page);
  await page.clock.pauseAt(time + 10_000);
  await press(page, "Breathing");
  await page.evaluate(() => document.activeViewTransition?.finished);
  const idle = await waveFrame(page);
  await page.clock.runFor(200);
  const drift = await waveFrame(page);
  expect(drift).not.toEqual(idle);
  expect(drift.radius).toBeCloseTo(idle.radius, 1);
  await expect(page.getByRole("timer")).toHaveCount(0);
  await press(page, "3s");
  expect(await waveFrame(page)).toEqual(drift);
  await press(page, "Start");
  await expect(page.getByRole("timer", { name: "Starts in" })).toHaveText("4");
  expect(await waveFrame(page)).toEqual(drift);
  await page.clock.fastForward(4_000);
  const resting = await waveFrame(page);
  await page.clock.fastForward(1_500);
  await press(page, "Pause");
  const paused = await waveFrame(page);
  expect(paused.radius).toBeGreaterThan(resting.radius + 0.03);
  await page.clock.fastForward(30_000);
  expect(await waveFrame(page)).toEqual(paused);
  await press(page, "Resume");
  expect(await waveFrame(page)).toEqual(paused);
  await page.clock.fastForward(1_500);
  await expect(page.getByRole("heading")).toHaveText("Breathe out");
  const full = await waveFrame(page);
  expect(full.radius).toBeGreaterThan(paused.radius + 0.03);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => waveFrame(page)).not.toEqual(full);
  const still = await waveFrame(page);
  await page.clock.fastForward(3_000);
  await expect(page.getByRole("heading")).toHaveText("Breathe in");
  expect(await waveFrame(page)).toEqual(still);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(() => waveFrame(page)).toEqual(resting);
  await page.clock.fastForward(54_000);
  await expect(page.getByRole("button", { name: "Again" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Breathing" })).toBeVisible();
});

test("the tray opens the same full page and leaves a running guide alone", async ({ page }) => {
  const time = Date.now();
  await page.clock.install({ time });
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  await page.clock.pauseAt(time + 10_000);
  await enlargeText(page);
  const draft = page.getByRole("radio").first();
  await draft.check();
  await command(page, "breath");
  const guide = page.locator("main.breath");
  await expect(page.getByRole("heading", { name: "Breathing" })).toBeFocused();
  await press(page, "Start");
  const titleBar = await page.locator(".window-drag").boundingBox();
  if (!titleBar) throw new Error("Missing window controls");
  expect(await guide.boundingBox()).toEqual({
    x: 0,
    y: titleBar.height,
    width: 760,
    height: 580 - titleBar.height,
  });
  await expect(page.locator(".sidebar")).toHaveAttribute("inert", "");
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await page.clock.fastForward(1_000);
  await command(page, "breath");
  await expect(page.getByRole("timer", { name: "Starts in" })).toHaveText("3");
  await page.evaluate(() => {
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ appLanguage: "ar" }));
    window.dispatchEvent(new StorageEvent("storage"));
  });
  await expect(page.getByRole("timer", { name: "يبدأ بعد" })).toHaveText("3");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.clock.fastForward(4_000);
  await press(page, "إيقاف مؤقت");
  await command(page, "breath");
  await expect(guide.getByRole("heading")).toHaveText("متوقف مؤقتًا");
  const remaining = page.getByRole("timer", { name: "الوقت المتبقي", exact: true });
  await expect(remaining).toHaveCSS("direction", "ltr");
  await expect(remaining).toHaveText("0:55");
  await expect(guide.locator(".breath-controls")).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(guide).toHaveCount(0);
  await expect(page.getByRole("button", { name: "التنفّس" })).toBeFocused();
  await expect(draft).toBeChecked();
  expect(await stored(page, "micStarts")).toBeNull();
});

test("Breathing cannot replace an active conversation or interrupt a recording", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await command(page, "breath");
  const meter = page.getByRole("meter");
  await expect(meter).toBeVisible();
  await command(page, "breath");
  await expect(page.locator("main.breath")).toHaveCount(0);
  await expect(meter).toBeVisible();
  await page.keyboard.press("Escape");
  await hangUp(page);
  await expect(page.getByRole("button", { name: "Breathing" })).toBeVisible();
});
