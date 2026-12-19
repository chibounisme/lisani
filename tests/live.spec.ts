import { expect, test } from "@playwright/test";
import { begin, ready } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";

test("live bars move vertically in place and settle when the microphone goes quiet", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await ready(page, {});
  await begin(page);
  await press(page, "Start speaking");
  const bars = page.locator(".signal-bars span");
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
  await press(page, "Send reply");
  await expect(bars).toHaveCount(0);
});

test("the microphone waits through a long pause without calling a local recognizer", async ({
  page,
}) => {
  await page.clock.install();
  await ready(page);
  await begin(page);
  await press(page, "Start speaking");
  const signal = page.getByRole("meter", { name: "Microphone level" });
  await expect(signal).toHaveAttribute("value", "50");
  await expect(signal).toBeInViewport();
  await expect(page.locator(".input-source bdi")).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("signal", "silent"));
  await page.clock.runFor(16_000);
  await expect(signal).toHaveAttribute("value", "0");
  await expect(page.getByRole("log", { name: "Live transcript" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Send reply" })).toBeEnabled();
  await page.keyboard.press("Escape");
  expect(await stored(page, "finished")).toBeNull();
  expect(await stored(page, "preview")).toBeNull();
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("input warnings stay visible without system recognition", async ({ page }) => {
  await ready(page);
  await begin(page);
  await page.evaluate(() => sessionStorage.setItem("signal", "clip"));
  await press(page, "Start speaking");
  await expect(page.getByText(/Input too loud/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Hide live transcript" })).toHaveCount(0);
  await press(page, "Send reply");
  await press(page, "End conversation");
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  await press(page, "Timing and delivery");
  await expect(page.getByText("Speech", { exact: true })).toBeVisible();
});

test("immediate cancel skips conversion and validation of a very short recording", async ({
  page,
}) => {
  await ready(page, {});
  await begin(page);
  await page.evaluate(() => sessionStorage.setItem("justOpened", "1"));
  await press(page, "Start speaking");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.evaluate(() => sessionStorage.removeItem("justOpened"));
  await press(page, "Start speaking");
  await expect(page.getByRole("button", { name: "Send reply" })).toBeVisible();
});
