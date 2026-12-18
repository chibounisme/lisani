import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { command } from "./features";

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
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("escaped"))).toBe("yes");
  await expect(page.getByRole("button", { name: "Start rehearsing" })).toBeVisible();
});

test("leaving before or during a break cancels the timer without starting a practice", async ({
  page,
}) => {
  const time = Date.now();
  await page.clock.install({ time });
  await openDesktop(page, { denied: true, model: "missing" });
  await page.clock.pauseAt(time + 10_000);
  for (const delay of [0, 2_000, 30_500]) {
    await press(page, "Quick breath");
    await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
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
  expect(
    await page.evaluate(() =>
      ["micStarts", "studio", "sends", "request_coaching", "check_openai_model"].map((key) =>
        sessionStorage.getItem(key),
      ),
    ),
  ).toEqual([null, null, null, null, null]);
});

test("the wave follows the chosen rhythm, freezes on pause and respects reduced motion", async ({
  page,
}) => {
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
  await page.getByRole("radio", { name: "3s in · 3s out" }).check();
  await press(page, "Start");
  await page.clock.fastForward(3_999);
  expect(await motion()).toEqual([]);
  await page.clock.runFor(1);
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
  await expect(page.getByRole("heading")).toHaveText("Breathe out");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(motion).toContainEqual(moving);
  await page.clock.fastForward(57_000);
  await expect(page.getByRole("heading")).toHaveText("A minute has passed.");
  await expect.poll(motion).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Quick breath" })).toBeVisible();
});

async function openBreakWindow(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(window, "isTauri", { value: true });
    Object.defineProperty(window, "__LISANI_MAC__", { value: true });
    const currentWebview = { label: "breath" };
    const requests: string[] = [];
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      value: {
        metadata: { currentWebview, currentWindow: currentWebview },
        async invoke(command: string) {
          requests.push(command);
          sessionStorage.setItem("requests", requests.join(","));
          if (sessionStorage.getItem("refuse")) throw "Couldn’t close Quick breath.";
        },
      },
    });
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ largeText: true }));
  });
  await page.setViewportSize({ width: 360, height: 420 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Quick breath" })).toBeFocused();
}

test("the tray window works before setup and only requests dismissal on Escape", async ({
  page,
}) => {
  await openBreakWindow(page);
  const root = page.locator("html");
  await expect(root).toHaveClass("large");
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("[data-tauri-drag-region]")).toHaveCount(0);
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "4s in · 4s out" })).toBeChecked();
  await page.emulateMedia({ colorScheme: "light" });
  await expect(root).toHaveAttribute("data-theme", "light");
  await press(page, "Start");
  await press(page, "Pause");
  await page.evaluate(() => {
    document.documentElement.dir = "rtl";
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ theme: "dark" }));
    window.dispatchEvent(new StorageEvent("storage"));
  });
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(root).not.toHaveClass("large");
  await expect(page.getByRole("heading", { name: "Paused" })).toBeVisible();
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => sessionStorage.getItem("requests"))).toBe("finish_breath");
});

test("the tray window keeps Done available if the desktop refuses to close", async ({ page }) => {
  await openBreakWindow(page);
  await page.evaluate(() => sessionStorage.setItem("refuse", "1"));
  await press(page, "Done");
  await expect(page.getByRole("alert")).toBeInViewport();
  await expect(page.getByRole("button", { name: "Done" })).toBeInViewport({ ratio: 1 });
  await page.evaluate(() => sessionStorage.removeItem("refuse"));
  await press(page, "Done");
  expect(await page.evaluate(() => sessionStorage.getItem("requests"))).toBe(
    "finish_breath,finish_breath",
  );
});

test("the smallest tray window shows the whole breathing note with larger text", async ({
  page,
}) => {
  await openBreakWindow(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(page.locator(".breath-note")).toBeInViewport({ ratio: 1 });
  const done = page.getByRole("button", { name: "Done" });
  const start = page.getByRole("button", { name: "Start" });
  await expect(start).toBeInViewport({ ratio: 1 });
  await expect(done).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button")).toHaveText(["Start", "Done"]);
  await expect(page.getByRole("group", { name: "Rhythm" })).toBeInViewport({ ratio: 1 });
  await start.click();
  await expect(done).toBeInViewport({ ratio: 1 });
  await done.press("Enter");
  expect(await page.evaluate(() => sessionStorage.getItem("requests"))).toBe("finish_breath");
});

test("a large-text break fits the tray window with the visual guide available", async ({
  page,
}) => {
  await openBreakWindow(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 580, height: 560 });
  await expect(page.getByRole("group", { name: "Rhythm" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Done" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("group", { name: "Rhythm" })).toBeInViewport({ ratio: 1 });
});

test("widening a short tray window keeps the guide and pace together", async ({ page }) => {
  await openBreakWindow(page);
  await page.setViewportSize({ width: 640, height: 420 });
  await expect(page.getByRole("group", { name: "Rhythm" })).toBeInViewport({ ratio: 1 });
  await press(page, "Start");
  await press(page, "Pause");
  await expect(page.locator(".breath-wave")).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Resume" })).toBeInViewport({ ratio: 1 });
});
