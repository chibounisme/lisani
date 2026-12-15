import { expect, test } from "@playwright/test";
import { begin, ready } from "./conversation";
import { press } from "./desktop";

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
  await press(page, "Done speaking");
  await expect(bars).toHaveCount(0);
});

test("the signal and draft words survive a long pause until the speaker stops", async ({
  page,
}) => {
  await page.clock.install();
  await ready(page, {});
  await begin(page);

  await press(page, "Start speaking");
  const signal = page.getByRole("meter", { name: "Microphone level" });
  await expect(signal).toHaveAttribute("value", "50");
  await expect(signal).toBeInViewport();
  await expect(page.getByText("Speech detected")).toHaveCount(0);
  const draft = page.getByRole("log", { name: "Live transcript" });
  await expect(page.locator(".input-source bdi")).toBeVisible();
  await expect(draft).toHaveAttribute("aria-live", "off");
  await expect(draft).toContainText("I would wait until Thursday");
  await expect(draft.getByLabel("Draft words")).toHaveText(" until Thursday");
  await page.evaluate(() => sessionStorage.setItem("signal", "silent"));
  await page.clock.runFor(16_000);
  await expect(signal).toHaveAttribute("value", "0");
  await expect(page.getByText("Listening", { exact: true })).toHaveCount(0);
  await expect(draft).toContainText("Thursday");
  const done = page.getByRole("button", { name: "Done speaking" });
  const top = (await done.boundingBox())?.y;
  await press(page, "Hide live transcript");
  await expect(draft).toHaveCount(0);
  expect((await done.boundingBox())?.y).toEqual(top);
  await done.click();
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  await expect(draft).toHaveCount(0);
});
test("a slow caption delays the next decode without adding another full interval", async ({
  page,
}) => {
  const now = Date.now();
  await page.clock.install({ time: now });
  await ready(page, {}, { delayed: "live" });
  await begin(page);
  await page.clock.pauseAt(now + 10000);
  await press(page, "Start speaking");
  const preview = () => page.evaluate(() => sessionStorage.getItem("preview"));
  await expect.poll(preview).toBe("1");
  await page.evaluate(() => sessionStorage.removeItem("preview"));
  await page.clock.runFor(1300);
  expect(await preview()).toBeNull();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-preview")));
  await expect(page.getByRole("log")).toHaveText("Old draft");
  await page.clock.runFor(150);
  expect(await preview()).toBe("1");
  await page.keyboard.press("Escape");
});

test("a pending caption cannot hold the mic open or leak into another take", async ({ page }) => {
  await ready(page, {}, { delayed: "live" });
  await begin(page);
  await press(page, "Start speaking");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("preview"))).toBe("1");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
  await press(page, "Start speaking");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-preview")));
  await expect(page.getByRole("log", { name: "Live transcript" })).toContainText(
    "I would wait until Thursday",
  );
  await expect(page.getByText(/Old draft/)).toHaveCount(0);
  await press(page, "Done speaking");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
});
test("input warnings stay visible without asking the speaker to install a model", async ({
  page,
}) => {
  await ready(page, {}, { model: "missing" });
  await begin(page);
  await page.evaluate(() => sessionStorage.setItem("signal", "clip"));
  await press(page, "Start speaking");
  await expect(page.getByText(/Input too loud/)).toBeVisible();
  await expect(page.getByText(/Download English in Settings/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Hide live transcript" })).toHaveCount(0);
  await press(page, "Done speaking");
  await press(page, "End conversation");
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  await press(page, "Timing and delivery");
  await expect(page.getByText("Speech", { exact: true })).toBeVisible();
});

test("reading earlier captions pauses scrolling until the speaker jumps back", async ({ page }) => {
  await ready(page, {});
  await begin(page);
  await page.evaluate(() => sessionStorage.setItem("longDraft", "A later sentence."));
  await press(page, "Start speaking");
  const draft = page.getByRole("log", { name: "Live transcript" });
  await expect(draft).toContainText("A later sentence.");
  await expect.poll(() => draft.evaluate((line) => line.scrollTop)).toBeGreaterThan(0);
  await draft.evaluate((line) => {
    line.scrollTop = 0;
  });
  await expect(page.getByRole("button", { name: "Jump to latest words" })).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("longDraft", "A new ending."));
  await expect(draft).toContainText("A new ending.");
  expect(await draft.evaluate((line) => line.scrollTop)).toEqual(0);
  await press(page, "Jump to latest words");
  await expect.poll(() => draft.evaluate((line) => line.scrollTop)).toBeGreaterThan(0);
  await page.keyboard.press("Escape");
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
  await expect(page.getByRole("button", { name: "Done speaking" })).toBeVisible();
});
