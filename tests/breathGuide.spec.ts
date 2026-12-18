import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { enlargeText } from "./features";
import { mockVoices, us, voiceState } from "./voices";

async function setup(page: Page) {
  const time = Date.now();
  await page.clock.install({ time });
  await openDesktop(page, { denied: true, speech: "unavailable" });
  await page.clock.pauseAt(time + 10_000);
  await press(page, "Practice");
  await press(page, "Quick breath");
  return {
    heading: page.getByRole("heading", { level: 1 }),
    lead: page.getByRole("timer", { name: "Starts in" }),
    count: page.getByRole("timer", { name: "Breath remaining" }),
    remaining: page.getByRole("timer", { name: "Time remaining" }),
  };
}

test("setup waits for Start and keeps rhythm and duration fixed until the session ends", async ({
  page,
}) => {
  await mockVoices(page, [us]);
  const { heading, lead, count, remaining } = await setup(page);
  await expect(heading).toHaveText("Quick breath");
  await expect(page.getByRole("radio", { name: "4s in · 4s out" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "1 minute" })).toBeChecked();
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.getByText("Spoken cues")).toHaveCount(0);
  await page.clock.fastForward(90_000);
  await expect(page.getByRole("timer")).toHaveCount(0);
  await page.getByRole("radio", { name: "3s in · 3s out" }).check();
  await expect(page.getByText("3s in · 3s out")).toBeVisible();
  await press(page, "Start");
  await expect(heading).toBeFocused();
  await expect(heading).toHaveText("Get ready");
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(lead).toHaveText("4");
  await page.clock.fastForward(3_999);
  await expect(lead).toHaveText("1");
  await expect(remaining).toHaveCount(0);
  await page.clock.runFor(1);
  await expect(lead).toHaveCount(0);
  await expect(heading).toHaveText("Breathe in");
  await expect(count).toHaveText("3s");
  await expect(remaining).toHaveText("1:00");
  await expect(page.getByRole("group")).toHaveCount(0);
  await page.clock.fastForward(2_999);
  await expect(count).toHaveText("1s");
  await page.clock.runFor(1);
  await expect(heading).toHaveText("Breathe out");
  await expect(count).toHaveText("3s");
  await expect(remaining).toHaveText("0:57");
  await page.clock.fastForward(3_000);
  await expect(heading).toHaveText("Breathe in");
  await page.clock.fastForward(53_999);
  await expect(heading).toHaveText("Breathe out");
  await expect(count).toHaveText("1s");
  await page.clock.runFor(1);
  await expect(heading).toHaveText("A minute has passed.");
  await expect(page.getByRole("timer")).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "3s in · 3s out" })).toBeChecked();
  expect(await voiceState(page, "utterances")).toBeNull();
});

test("keyboard selection changes only setup and Escape stops the countdown", async ({ page }) => {
  const { heading, lead, remaining } = await setup(page);
  const rhythm = page.getByRole("radio", { name: "4s in · 4s out" });
  await rhythm.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "5s in · 5s out" })).toBeChecked();
  await page.getByRole("radio", { name: "1 minute" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "5 minutes" })).toBeChecked();
  await page.getByRole("button", { name: "Start" }).press("Enter");
  await expect(heading).toHaveText("Get ready");
  await expect(lead).toHaveText("4");
  await expect(remaining).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.clock.fastForward(5_000);
  await expect(lead).toHaveCount(0);
  await expect(remaining).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Quick breath" })).toBeFocused();
});

test("four centered digits count down before the wave and controls appear", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  const { heading, lead, count, remaining } = await setup(page);
  await enlargeText(page);
  await press(page, "Start");
  await expect(heading).toHaveText("Get ready");
  const wave = page.locator(".breath-wave");
  const stop = page.getByRole("button", { name: "Stop", exact: true });
  const pause = page.getByRole("button", { name: "Pause" });
  for (const digit of ["4", "3", "2", "1"]) {
    await expect(lead).toHaveText(digit);
    const box = await lead.boundingBox();
    if (!box) throw new Error("Missing countdown");
    expect(box.x + box.width / 2).toBeCloseTo(380, 0);
    expect(box.y + box.height / 2).toBeCloseTo(290, 0);
    await expect(wave).toHaveCSS("visibility", "hidden");
    await expect(page.getByRole("button")).toHaveCount(1);
    await expect(stop).toBeInViewport({ ratio: 1 });
    await expect(remaining).toHaveCount(0);
    await page.clock.fastForward(digit === "1" ? 999 : 1_000);
  }
  await expect(lead).toHaveText("1");
  await expect(pause).toHaveCount(0);
  await page.clock.runFor(1);
  await expect(heading).toHaveText("Breathe in");
  await expect(lead).toHaveCount(0);
  await expect(wave).toBeVisible();
  await expect(pause).toBeVisible();
  await expect(remaining).toHaveText("1:00");
  await expect(count).toHaveText("4s");
});

test("pause freezes both clocks and resume keeps keyboard focus through the next cue", async ({
  page,
}) => {
  const { heading, count, remaining } = await setup(page);
  await press(page, "Start");
  await page.clock.fastForward(6_500);
  await press(page, "Pause");
  await expect(heading).toHaveText("Paused");
  await expect(page.getByRole("radio")).toHaveCount(0);
  await page.clock.fastForward(61_000);
  await expect(count).toHaveText("2s");
  await expect(remaining).toHaveText("0:58");
  await page.getByRole("button", { name: "Resume" }).focus();
  await page.keyboard.press("Enter");
  await page.clock.fastForward(1_499);
  await expect(heading).toHaveText("Breathe in");
  await expect(count).toHaveText("1s");
  await page.clock.runFor(1);
  await expect(heading).toHaveText("Breathe out");
  await expect(count).toHaveText("4s");
  await expect(page.getByRole("button", { name: "Pause" })).toBeFocused();
});

test("returning to a hidden guide restores the current cue and wave position", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const { heading, count, remaining } = await setup(page);
  await press(page, "Start");
  const lift = page.locator(".breath-lift");
  const height = () =>
    lift.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const wave = element.closest(".breath-wave")?.getBoundingClientRect();
      if (!wave) throw new Error("Missing wave");
      return (box.top - wave.top) / wave.height;
    });
  await page.clock.fastForward(4_000);
  await press(page, "Pause");
  const resting = await height();
  expect(resting).toBeCloseTo(0.46, 2);
  await press(page, "Resume");
  await page.clock.fastForward(500);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => lift.evaluate((element) => element.getAnimations().length)).toBe(0);
  await page.clock.fastForward(12_000);
  await page.evaluate(() => {
    Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(heading).toHaveText("Breathe out");
  await expect(count).toHaveText("4s");
  await expect(remaining).toHaveText("0:48");
  await press(page, "Pause");
  expect(await height()).toBeLessThan(0.05);
  await press(page, "Resume");
  await page.clock.fastForward(3_500);
  await expect(heading).toHaveText("Breathe in");
  await press(page, "Pause");
  expect(await height()).toBeCloseTo(resting, 2);
});

test("a minute with four-second cues ends without a partial inhale", async ({ page }) => {
  const { heading, count, remaining } = await setup(page);
  await press(page, "Start");
  await page.clock.fastForward(59_999);
  await expect(heading).toHaveText("Breathe out");
  await expect(count).toHaveText("1s");
  await page.clock.runFor(1);
  await expect(heading).toHaveText("At your own pace");
  await expect(count).toHaveCount(0);
  await expect(remaining).toHaveText("0:04");
  await page.clock.fastForward(4_000);
  await expect(heading).toHaveText("A minute has passed.");
  await page.getByRole("radio", { name: "5s in · 5s out" }).check();
  await page.getByRole("radio", { name: "5 minutes" }).check();
  await press(page, "Start again");
  await expect(heading).toHaveText("Get ready");
  await expect(remaining).toHaveCount(0);
  await page.clock.fastForward(4_000);
  await expect(remaining).toHaveText("5:00");
  await page.clock.fastForward(5_000);
  await expect(heading).toHaveText("Breathe out");
  await expect(count).toHaveText("5s");
  await expect(remaining).toHaveText("4:55");
  await page.clock.fastForward(294_999);
  await expect(count).toHaveText("1s");
  await page.clock.runFor(1);
  await expect(heading).toHaveText("Five minutes have passed.");
});

test("large-text cues and controls stay readable in both themes", async ({ page }) => {
  const time = Date.now();
  await page.clock.install({ time });
  await openDesktop(page, { mac: true });
  await enlargeText(page);
  await press(page, "Practice");
  await press(page, "Quick breath");
  await page.evaluate(() => {
    document.documentElement.dir = "rtl";
  });
  await page.setViewportSize({ width: 760, height: 580 });
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, contrast: "more" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", colorScheme);
    await expect(page.getByText("1 minute", { exact: true })).toHaveCSS("direction", "ltr");
    await expect(page.getByRole("button", { name: "Start" })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Done" })).toBeInViewport({ ratio: 1 });
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(
      violations.flatMap((issue) => issue.nodes.map((node) => [issue.id, node.target])),
    ).toEqual([]);
  }
  await page.clock.pauseAt(time + 30_000);
  await press(page, "Start");
  await page.clock.fastForward(4_000);
  await expect(page.getByRole("button", { name: "Pause" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeInViewport({
    ratio: 1,
  });
  await expect(page.getByRole("timer", { name: "Time remaining" })).toHaveCSS("direction", "ltr");
});
