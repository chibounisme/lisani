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
  await expect(page.getByRole("button", { name: "Start practice" })).toBeVisible();
});

test("a silent minute can become a longer rest without microphone or network access", async ({
  page,
}) => {
  const time = Date.now();
  await page.clock.install({ time });
  await openDesktop(page, { denied: true, model: "missing" });
  await page.clock.pauseAt(time + 10_000);
  await press(page, "Quick breath");
  await expect(page.getByRole("button", { name: "1 minute" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByLabel("Breathing pace")).toHaveValue("4");
  await expect(page.getByText(/dizzy/)).toBeVisible();
  await page.clock.fastForward(59_999);
  await expect(page.getByRole("heading", { name: "Breathe out" })).toBeVisible();
  await page.clock.runFor(1);
  await expect(page.getByRole("heading", { name: "A minute has passed." })).toBeVisible();
  await press(page, "5 more minutes");
  await page.clock.fastForward(60_000);
  await press(page, "Rest your hands");
  await expect(page.getByLabel("Breathing pace")).toHaveCount(0);
  await expect(page.getByText(/Notice a sound/)).toBeVisible();
  await page.clock.fastForward(239_999);
  await expect(page.getByRole("heading", { name: "Let your hands rest." })).toBeVisible();
  await page.clock.runFor(1);
  await expect(page.getByRole("heading", { name: "Five minutes have passed." })).toBeVisible();
  await press(page, "Done");
  await expect(page.getByRole("button", { name: "Quick breath" })).toBeVisible();
  expect(
    await page.evaluate(() =>
      ["micStarts", "sends", "request_coaching", "check_openai_model"].map((key) =>
        sessionStorage.getItem(key),
      ),
    ),
  ).toEqual([null, null, null, null]);
});

test("the light follows the breathing guide until paused or reduced motion is enabled", async ({
  page,
}) => {
  const time = Date.now();
  await page.clock.install({ time });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openDesktop(page);
  await page.clock.pauseAt(time + 10_000);
  await press(page, "Quick breath");
  const light = page.locator(".breath-light");
  const movement = () =>
    light.evaluate((element) =>
      element.getAnimations().map((animation) => animation.effect?.getComputedTiming().duration),
    );
  expect(await movement()).toEqual([]);
  await page.clock.fastForward(4_000);
  await expect.poll(movement).toEqual([4_000]);
  await press(page, "Pause");
  await expect.poll(movement).toEqual([]);
  await press(page, "Resume");
  await expect.poll(movement).toEqual([4_000]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(movement).toEqual([]);
  await page.clock.fastForward(4_000);
  await expect(page.getByRole("heading")).toHaveText("Breathe out");
  await page.getByLabel("Breathing pace").selectOption("3");
  await page.clock.fastForward(4_000);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(movement).toEqual([3_000]);
  await press(page, "Rest your hands");
  await expect.poll(movement).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Quick breath" })).toBeVisible();
});

test("switching to five minutes or leaving early cancels the previous timer", async ({ page }) => {
  const time = Date.now();
  await page.clock.install({ time });
  await openDesktop(page);
  await page.clock.pauseAt(time + 10_000);
  await press(page, "Quick breath");
  await page.clock.fastForward(30_000);
  await press(page, "5 minutes");
  await page.clock.fastForward(30_000);
  await expect(page.getByRole("timer")).toHaveText("4:30");
  await page.keyboard.press("Escape");
  await page.clock.fastForward(269_500);
  await press(page, "Quick breath");
  await page.clock.runFor(1_000);
  await expect(page.getByRole("timer")).toHaveText("0:59");
  await expect(page.getByRole("button", { name: "Practice my first line" })).toHaveCount(0);
  await press(page, "Pace a sentence");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBeNull();
});

for (const name of ["Practice call", "Pace a sentence"]) {
  test(`go straight from a break to ${name}`, async ({ page }) => {
    await openDesktop(page);
    await press(page, "Quick breath");
    await press(page, name);
    await expect(page.getByRole("group", { name: "Exercise mode" })).toBeVisible();
    await expect(page.getByRole("main", { name })).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBeNull();
  });
}

async function openBreakWindow(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(window, "isTauri", { value: true });
    Object.defineProperty(window, "__LISANI_MAC__", { value: true });
    const currentWebview = { label: "breath" };
    const requests: string[] = [];
    Object.defineProperty(window, "__TAURI_INTERNALS__", {
      value: {
        metadata: { currentWebview, currentWindow: currentWebview },
        async invoke(command: string, args: { action?: string }) {
          requests.push(`${command} ${args?.action}`);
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
  await expect(page.getByRole("heading", { name: "Let your shoulders settle." })).toBeFocused();
}

test("the tray window works before setup and only requests dismissal on Escape", async ({
  page,
}) => {
  await openBreakWindow(page);
  const root = page.locator("html");
  await expect(root).toHaveClass("large");
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("[data-tauri-drag-region]")).toHaveCount(0);
  await expect(page.getByRole("banner")).not.toContainText("Quick breath");
  await expect(page.getByText("Spoken cues", { exact: true })).toBeInViewport({ ratio: 1 });
  await page.emulateMedia({ colorScheme: "light" });
  await expect(root).toHaveAttribute("data-theme", "light");
  await press(page, "Rest your hands");
  await page.evaluate(() => {
    document.documentElement.dir = "rtl";
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ theme: "dark" }));
    window.dispatchEvent(new StorageEvent("storage"));
  });
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(root).not.toHaveClass("large");
  await expect(page.getByRole("heading", { name: "Let your hands rest." })).toBeVisible();
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => sessionStorage.getItem("requests"))).toBe("finish_breath done");
});

test("the tray window keeps Done available if the desktop refuses a handoff", async ({ page }) => {
  await openBreakWindow(page);
  await page.evaluate(() => sessionStorage.setItem("refuse", "1"));
  await press(page, "Practice call");
  await expect(page.getByRole("alert")).toBeInViewport();
  await page.evaluate(() => sessionStorage.removeItem("refuse"));
  await press(page, "Done");
  expect(await page.evaluate(() => sessionStorage.getItem("requests"))).toBe(
    "finish_breath call,finish_breath done",
  );
});

test("the smallest tray window shows the whole breathing note with larger text", async ({
  page,
}) => {
  await openBreakWindow(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(page.locator(".breath-note")).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Rest your hands" })).toBeInViewport({
    ratio: 1,
  });
  await expect(page.locator(".breath-actions")).toBeInViewport({ ratio: 1 });
});

test("a large-text break fits the tray window with the visual guide available", async ({
  page,
}) => {
  await openBreakWindow(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 580, height: 560 });
  await expect(page.getByLabel("Breathing pace")).toBeVisible();
  await expect(page.getByRole("button", { name: "Done" })).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".breath-actions")).toBeInViewport({ ratio: 1 });
});

test("widening a short tray window keeps the guide and practice actions together", async ({
  page,
}) => {
  await openBreakWindow(page);
  await page.setViewportSize({ width: 640, height: 420 });
  await press(page, "Pause");
  await expect(page.locator(".breath-actions")).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Resume" })).toBeInViewport({ ratio: 1 });
});

for (const [name, action] of [
  ["Practice call", "call"],
  ["Pace a sentence", "pacing"],
] as const) {
  test(`the small tray window only requests ${name} after a click`, async ({ page }) => {
    await openBreakWindow(page);
    const panel = page.locator(".breath");
    expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(await page.evaluate(() => sessionStorage.getItem("requests"))).toBeNull();
    await press(page, name);
    expect(await page.evaluate(() => sessionStorage.getItem("requests"))).toBe(
      `finish_breath ${action}`,
    );
  });
}
