import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

async function start(page: Page, reducedMotion: "reduce" | "no-preference") {
  const time = Date.now();
  await page.clock.install({ time });
  await page.emulateMedia({ reducedMotion });
  await openDesktop(page);
  await press(page, "Quick breath");
  await page.evaluate(() => document.activeViewTransition?.finished);
  await page.clock.pauseAt(time + 10_000);
  await press(page, "Start");
  await expect(page.getByRole("timer", { name: "Starts in" })).toHaveText("4");
  return page.locator(".breath-thread path");
}

test("the countdown ring opens into the first wave and pauses with it", async ({ page }) => {
  const thread = await start(page, "no-preference");
  await expect(thread).toBeVisible();
  const ring = await thread.evaluateHandle((path) => path);
  const width = () => thread.evaluate((path) => path.getBoundingClientRect().width);
  const diameter = await width();
  await page.clock.fastForward(4_000);
  await expect(page.getByRole("heading")).toHaveText("Breathe in");
  await page.clock.runFor(350);
  await press(page, "Pause");
  expect(await thread.evaluate((path, before) => path === before, ring)).toBe(true);
  const paused = await width();
  expect(paused).toBeGreaterThan(diameter);
  await page.clock.runFor(2_000);
  expect(await width()).toBeCloseTo(paused, 1);
  await press(page, "Resume");
  await page.clock.runFor(350);
  await press(page, "Pause");
  expect(await width()).toBeGreaterThan(paused);
  await press(page, "Resume");
  await page.clock.runFor(700);
  await expect(thread).toBeHidden();
  await expect(page.locator(".breath-wave")).toBeVisible();
  await page.clock.fastForward(6_600);
  await page.clock.runFor(350);
  await expect(page.getByRole("heading")).toHaveText("Breathe in");
  await expect(thread).toBeHidden();
});

test("reduced motion goes straight from the countdown to the still wave", async ({ page }) => {
  const thread = await start(page, "reduce");
  await page.clock.fastForward(4_000);
  await expect(page.getByRole("heading")).toHaveText("Breathe in");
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
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.clock.runFor(4_000);
  await expect(page.getByRole("heading")).toHaveText("Breathe in");
  await expect(thread).toBeHidden();
  await page.clock.fastForward(2_000);
  await page.evaluate(() => {
    Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.getByRole("timer", { name: "Time remaining" })).toHaveText("0:58");
  await expect(thread).toBeHidden();
  await press(page, "Stop");
  await expect(page.getByRole("button", { name: "Quick breath" })).toBeFocused();
});
