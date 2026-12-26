import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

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
  await expect(page.getByRole("timer", { name: "Time remaining" })).toHaveText("1:00");
  await page.clock.fastForward(999);
  await expect(count).toHaveText("4s");
  await page.clock.runFor(1);
  await expect(count).toHaveText("3s");
  await page.clock.fastForward(3_000);
  await expect(page.getByRole("heading")).toHaveText("Breathe out");
  await page.clock.fastForward(4_000);
  await expect(page.getByRole("heading")).toHaveText("Breathe in");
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
  await expect(page.getByRole("heading", { name: "Breathing" })).toBeFocused();
});
