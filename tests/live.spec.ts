import { expect, test } from "@playwright/test";
import { begin, hangUp, ready, reply } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";

test("live bars move vertically in place and settle when the microphone goes quiet", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await ready(page);
  await begin(page);
  const bars = page.locator(".signal .signal-bars span");
  await expect(bars).toHaveCount(49);
  const position = () =>
    bars.evaluateAll((row) =>
      row.map((bar) => {
        const { x, y, height } = bar.getBoundingClientRect();
        return { x, center: Math.round(y + height / 2), height };
      }),
    );
  const active = await position();
  const center = active[24];
  if (!center) throw new Error("No center bar");
  expect(center.height).toBeGreaterThan(12);
  expect(active[0]?.height).toBeLessThan(center.height);
  expect(active[21]?.height).toEqual(active[27]?.height);
  await page.evaluate(() => sessionStorage.setItem("signal", "silent"));
  await expect(bars.nth(24)).toHaveCSS("height", "3px");
  expect(await position()).toEqual(active.map((bar) => ({ ...bar, height: 3 })));
  await page.evaluate(() => sessionStorage.removeItem("signal"));
  await expect.poll(position).toEqual(active);
  await press(page, "Mute");
  await expect(bars).toHaveCount(0);
});

test("the microphone waits through a long pause without calling a local recognizer", async ({
  page,
}) => {
  await page.clock.install();
  await page.addInitScript(() => {
    // Keep the simulated audio clock in sync with the long pause.
    Object.defineProperty(window, "AudioContext", {
      value: undefined,
      writable: true,
      configurable: true,
    });
  });
  await ready(page);
  await begin(page);
  const signal = page.getByRole("meter", { name: "Microphone level" });
  await expect(signal).toHaveAttribute("value", "50");
  await expect(signal).toBeInViewport();
  await expect(page.locator(".input-source bdi")).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("signal", "silent"));
  await page.clock.runFor(16_000);
  await expect(signal).toHaveAttribute("value", "0");
  await expect(page.getByRole("log", { name: "Live transcript" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Mute", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Send" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  expect(await stored(page, "finished")).toBeNull();
  expect(await stored(page, "preview")).toBeNull();
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("input warnings stay visible without system recognition", async ({ page }) => {
  await ready(page);
  await begin(page);
  await page.evaluate(() => sessionStorage.setItem("signal", "clip"));
  await expect(page.getByText(/Input too loud/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Hide live transcript" })).toHaveCount(0);
  await reply(page);
  await hangUp(page);
  await press(page, "Answers");
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  await press(page, "Speech analysis");
  await expect(page.getByText("Speech", { exact: true })).toBeVisible();
});

test("immediate cancel skips conversion and validation of a very short recording", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("justOpened", "1"));
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  expect(await stored(page, "finished")).toBeNull();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.evaluate(() => sessionStorage.removeItem("justOpened"));
  await press(page, "Unmute");
  await expect(page.getByRole("meter")).toBeVisible();
});
