import { expect, test } from "@playwright/test";
import { begin, ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, enlargeText, stored } from "./features";

test("Escape closes Quick breath as soon as it opens from the menu", async ({ page }) => {
  await openDesktop(page);
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector(".breath")) return;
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
  await expect(page.getByRole("button", { name: "Start rehearsing" })).toBeVisible();
});

test("leaving a break cancels the timer without starting a practice", async ({ page }) => {
  const time = Date.now();
  await page.clock.install({ time });
  await openDesktop(page, { denied: true, speech: "unavailable" });
  await page.clock.pauseAt(time + 10_000);
  for (const delay of [0, 2_000, 30_500]) {
    await press(page, "Quick breath");
    await expect(page.getByRole("button", { name: "Start", exact: true })).toBeVisible();
    await expect(page.getByRole("timer")).toHaveCount(0);
    if (delay) {
      await press(page, "Start");
      await page.clock.fastForward(delay);
      await page.keyboard.press("Escape");
    } else {
      await press(page, "Done");
    }
    await page.clock.fastForward(60_000);
    await expect(page.getByRole("button", { name: "Quick breath" })).toBeVisible();
  }
  for (const key of ["micStarts", "studio", "conversationStarts", "preview", "speechPrompt"]) {
    expect(await stored(page, key), key).toBeNull();
  }
});

test("the wave follows the chosen rhythm, pause and reduced motion", async ({ page }) => {
  const time = Date.now();
  await page.clock.install({ time });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openDesktop(page);
  await page.clock.pauseAt(time + 10_000);
  await press(page, "Practice");
  await press(page, "Quick breath");
  const wave = page.locator(".breath-wave");
  const motion = () =>
    wave.evaluate((element) =>
      element.getAnimations({ subtree: true }).map((animation) => ({
        duration: animation.effect?.getComputedTiming().duration,
        direction: animation.effect?.getTiming().direction,
        state: animation.playState,
      })),
    );
  const moving = { duration: 3_000, direction: "alternate", state: "running" };
  expect(await motion()).toEqual([]);
  await page.evaluate(() => document.activeViewTransition?.finished);
  const heading = page.getByRole("heading");
  await page.getByRole("radio", { name: "3s in · 3s out" }).check();
  await press(page, "Start");
  await expect(wave).toHaveCSS("visibility", "hidden");
  expect(await motion()).toEqual([]);
  await page.clock.fastForward(3_600);
  await expect(wave).toHaveCSS("visibility", "hidden");
  expect(await motion()).toEqual([]);
  await page.clock.runFor(400);
  await expect(wave).toBeVisible();
  await expect.poll(motion).toContainEqual(moving);
  await page.clock.fastForward(1_500);
  await press(page, "Pause");
  await expect.poll(motion).toContainEqual({ ...moving, state: "paused" });
  const position = () =>
    wave.evaluate((element) =>
      element.getAnimations({ subtree: true }).map((animation) => animation.currentTime),
    );
  const paused = await position();
  expect(paused.every((value) => value === 1_500)).toBe(true);
  await page.clock.fastForward(30_000);
  expect(await position()).toEqual(paused);
  await press(page, "Resume");
  await expect.poll(motion).toContainEqual(moving);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(motion).toEqual([]);
  await page.clock.fastForward(1_500);
  await expect(heading).toHaveText("Breathe out");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(motion).toContainEqual(moving);
  await page.clock.fastForward(57_000);
  await expect(heading).toHaveText("A minute has passed.");
  await expect.poll(motion).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Quick breath" })).toBeVisible();
});

test("the tray opens the same full page and leaves a running guide alone", async ({ page }) => {
  const time = Date.now();
  await page.clock.install({ time });
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page, { mac: true });
  await page.clock.pauseAt(time + 10_000);
  await enlargeText(page);
  const draft = page.locator(".today textarea");
  const text = "أسأل عن الطلب A-42";
  await draft.fill(text);
  await command(page, "breath");
  const guide = page.locator("main.breath");
  await expect(guide.getByRole("heading", { name: "Quick breath" })).toBeFocused();
  expect(await guide.boundingBox()).toEqual({ x: 0, y: 0, width: 760, height: 580 });
  await expect(page.locator(".shell")).toHaveCount(0);
  await press(page, "Start");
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
  await expect(remaining).toHaveText("0:59");
  await expect(guide.locator(".breath-clock")).toBeInViewport({ ratio: 1 });
  await press(page, "إيقاف");
  await expect(guide).toHaveCount(0);
  await expect(page.getByRole("button", { name: "استراحة تنفّس" })).toBeFocused();
  await expect(draft).toHaveValue(text);
  expect(await stored(page, "micStarts")).toBeNull();
});

test("Quick breath cannot replace an active conversation or interrupt a recording", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await command(page, "breath");
  await press(page, "Start speaking");
  const meter = page.getByRole("meter");
  await expect(meter).toBeVisible();
  await command(page, "breath");
  await expect(page.locator("main.breath")).toHaveCount(0);
  await expect(meter).toBeVisible();
  await page.keyboard.press("Escape");
  await press(page, "End conversation");
  await expect(page.getByRole("button", { name: "Quick breath" })).toBeVisible();
});
