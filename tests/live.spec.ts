import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { command } from "./features";
import { expectStableBox } from "./layout";

for (const task of ["briefing notes", "a long rehearsal"]) {
  test(`the transcript and recording controls stay together with ${task}`, async ({ page }) => {
    await page.setViewportSize({ width: 760, height: 580 });
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "no-preference" });
    await openDesktop(page, { mac: true });
    await press(page, "Settings");
    await page.getByRole("switch", { name: "Larger text" }).check();
    if (task === "briefing notes") {
      await press(page, "Practice");
      await press(page, "Present and take questions");
      await page.getByText("My notes").click();
    } else {
      await command(page, "rehearsal");
      await page
        .getByPlaceholder("A deadline has moved.")
        .fill("We have a new arrangement with the studio. The date will be next week. ".repeat(5));
      await page.getByPlaceholder("My team").fill("The design team");
      await page.getByPlaceholder("Agree on a new plan").fill("Confirm the date");
      await press(page, "Begin rehearsal");
    }
    await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
    await page.keyboard.press("Meta+Enter");
    const draft = page.getByRole("log", { name: "Live transcript" });
    await expect(draft).toContainText("Thursday");
    for (const element of [
      page.getByText("Speech detected"),
      draft,
      page.getByText("Built-in microphone"),
      page.getByRole("button", { name: "Done speaking" }),
      page.getByRole("button", { name: "Cancel recording" }),
    ]) {
      await expect(element).toBeInViewport({ ratio: 1 });
      expect(
        await element.evaluate((el) => {
          const { x, y, width, height } = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
        }),
      ).toBe(true);
    }
    await press(page, "Cancel recording");
    await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
  });
}

test("live bars move vertically in place and settle when the microphone goes quiet", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openDesktop(page);
  await press(page, "Start practice");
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
  await openDesktop(page);
  await press(page, "Start practice");
  const start = await page.getByRole("button", { name: "Start speaking" }).boundingBox();
  await press(page, "Start speaking");
  const signal = page.getByRole("meter", { name: "Microphone level" });
  await expect(signal).toHaveAttribute("value", "50");
  await expect(signal).toBeInViewport();
  await expect(page.getByText("Speech detected")).toBeVisible();
  const draft = page.getByRole("log", { name: "Live transcript" });
  await expect(page.getByText("Built-in microphone")).toBeVisible();
  await expect(draft).toHaveAttribute("aria-live", "off");
  await expect(draft).toContainText("I would wait until Thursday");
  await expect(draft.getByLabel("Draft words")).toHaveText(" until Thursday");
  await page.evaluate(() => sessionStorage.setItem("signal", "silent"));
  await page.clock.runFor(16_000);
  await expect(signal).toHaveAttribute("value", "0");
  await expect(page.getByText("Listening", { exact: true })).toBeVisible();
  await expect(draft).toContainText("Thursday");
  const done = page.getByRole("button", { name: "Done speaking" });
  await expectStableBox(done, start);
  await press(page, "Hide live transcript");
  await expect(draft).toHaveCount(0);
  await done.click();
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await expect(page.getByText(/Thursday/)).toHaveCount(0);
});
test("a slow caption delays the next decode without adding another full interval", async ({
  page,
}) => {
  const now = Date.now();
  await page.clock.install({ time: now });
  await openDesktop(page, { delayed: "live" });
  await page.clock.pauseAt(now + 10000);
  for (const name of ["Start practice", "Start speaking"]) await press(page, name);
  const preview = () => page.evaluate(() => sessionStorage.getItem("preview"));
  await expect.poll(preview).toBe("1");
  await page.evaluate(() => sessionStorage.removeItem("preview"));
  await page.clock.runFor(1300);
  expect(await preview()).toBeNull();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-preview")));
  await expect(page.getByRole("log")).toHaveText("Old draft");
  await page.clock.runFor(150);
  expect(await preview()).toBe("1");
  await press(page, "Cancel recording");
});

test("a pending caption cannot hold the mic open or leak into another take", async ({ page }) => {
  await openDesktop(page, { delayed: "live" });
  for (const name of ["Start practice", "Start speaking"]) await press(page, name);
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("preview"))).toBe("1");
  await press(page, "Cancel recording");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
  await press(page, "Start speaking");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-preview")));
  await expect(page.getByRole("log", { name: "Live transcript" })).toContainText(
    "I would wait until Thursday",
  );
  await expect(page.getByText(/Old draft/)).toHaveCount(0);
  await press(page, "Done speaking");
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
});
test("missing English and clipped audio leave separate messages and a working stop button", async ({
  page,
}) => {
  await openDesktop(page, { model: "missing" });
  await page.evaluate(() => sessionStorage.setItem("signal", "clip"));
  for (const name of ["Start practice", "Start speaking"]) await press(page, name);
  await expect(page.getByText(/Input too loud/)).toBeVisible();
  await expect(page.getByText(/Download English in Settings/)).toBeVisible();
  await press(page, "Done speaking");
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  await press(page, "Timing and delivery");
  await expect(page.getByText("Speech", { exact: true })).toBeVisible();
});

test("reading earlier captions pauses scrolling until the speaker jumps back", async ({ page }) => {
  await openDesktop(page);
  await page.evaluate(() => sessionStorage.setItem("longDraft", "A later sentence."));
  for (const label of ["Start practice", "Start speaking"]) await press(page, label);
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
  await press(page, "Cancel recording");
});

test("immediate cancel skips conversion and validation of a very short recording", async ({
  page,
}) => {
  await openDesktop(page);
  await page.evaluate(() => sessionStorage.setItem("justOpened", "1"));
  for (const name of ["Start practice", "Start speaking", "Cancel recording"])
    await press(page, name);
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.evaluate(() => sessionStorage.removeItem("justOpened"));
  await press(page, "Start speaking");
  await expect(page.getByRole("button", { name: "Done speaking" })).toBeVisible();
});
