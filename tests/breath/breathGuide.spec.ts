import { expect, type Page, test } from "@playwright/test";
import { mockVoices, us, voiceState } from "../mocks/voices";
import { cover, waveFrame } from "../support/breathWave";
import { openDesktop, press } from "../support/desktop";
import { enlargeText } from "../support/features";

async function setup(page: Page) {
  const time = Date.now();
  await page.clock.install({ time });
  await openDesktop(page, { denied: true });
  await page.clock.pauseAt(time + 10_000);
  await press(page, "Breathing");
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
  await expect(heading).toHaveText("Breathing");
  await expect(page.getByRole("button", { name: "4s" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "1 minute" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.getByText("Spoken cues")).toHaveCount(0);
  await page.clock.fastForward(90_000);
  await expect(page.getByRole("timer")).toHaveCount(0);
  await page.getByRole("button", { name: "3s" }).click();
  await expect(page.locator(".breath-wave")).not.toContainText(/\d/);
  await expect(page.locator(".breath-setup p")).toHaveCount(0);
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
  await expect(heading).toHaveText("Breathing");
  await expect(page.getByRole("timer")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Again" })).toBeFocused();
  await expect(page.getByRole("button", { name: "3s" })).toHaveAttribute("aria-pressed", "true");
  expect(await voiceState(page, "utterances")).toBeNull();
});

test("keyboard selection changes only setup and Escape stops the countdown", async ({ page }) => {
  const { heading, lead, remaining } = await setup(page);
  const rhythm = page.getByRole("button", { name: "4s" });
  await rhythm.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("button", { name: "5s" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "1 minute" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("button", { name: "5 minutes" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Start" }).press("Enter");
  await expect(heading).toHaveText("Get ready");
  await expect(lead).toHaveText("4");
  await expect(remaining).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.clock.fastForward(5_000);
  await expect(lead).toHaveCount(0);
  await expect(remaining).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Breathing" })).toBeFocused();
});

test("the count-in stays centered inside the wave with only Stop available", async ({ page }) => {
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
    const box = await wave.locator(".breath-cue").boundingBox();
    if (!box) throw new Error("Missing countdown");
    expect(box.x + box.width / 2).toBeCloseTo(380, 0);
    const frame = await wave.boundingBox();
    if (!frame) throw Error("Missing ring");
    expect(box.y + box.height / 2).toBeCloseTo(frame.y + frame.height / 2, 0);
    await expect(wave).toBeVisible();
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
  await expect(remaining).toHaveText("0:56");
  await expect(remaining).toHaveClass("sr-only");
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
  await expect(count).toHaveCount(0);
  await expect(remaining).toHaveText("0:54");
  await expect(remaining).not.toHaveClass("sr-only");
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
  const { heading, lead, count, remaining } = await setup(page);
  await press(page, "Start");
  await expect(lead).toHaveText("4");
  await page.clock.fastForward(4_000);
  await press(page, "Pause");
  const resting = await waveFrame(page);
  await press(page, "Resume");
  await page.clock.fastForward(500);
  await cover(page, true);
  const covered = await waveFrame(page);
  await page.clock.fastForward(12_000);
  expect(await waveFrame(page)).toEqual(covered);
  await cover(page, false);
  await expect(heading).toHaveText("Breathe out");
  await expect(count).toHaveText("4s");
  await expect(remaining).toHaveText("0:44");
  await press(page, "Pause");
  expect((await waveFrame(page)).radius).toBeGreaterThan(resting.radius + 0.08);
  await press(page, "Resume");
  await page.clock.fastForward(3_500);
  await expect(heading).toHaveText("Breathe in");
  await press(page, "Pause");
  expect(await waveFrame(page)).toEqual(resting);
});

test("the final exhale returns directly to replay, and changing pace restores Start", async ({
  page,
}) => {
  const { heading, count, remaining } = await setup(page);
  await press(page, "Start");
  await page.clock.fastForward(59_999);
  await expect(heading).toHaveText("Breathe out");
  await expect(count).toHaveText("1s");
  await expect(remaining).toHaveText("0:01");
  await page.clock.runFor(1);
  await expect(heading).toHaveText("Breathing");
  await expect(page.getByRole("timer")).toHaveCount(0);
  const again = page.getByRole("button", { name: "Again" });
  await expect(again).toBeFocused();
  await press(page, "4s");
  await expect(again).toBeVisible();
  await press(page, "5s");
  await expect(again).toHaveCount(0);
  await press(page, "5 minutes");
  await press(page, "Start");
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
  await expect(again).toBeFocused();
  await press(page, "Again");
  await page.clock.fastForward(4_000);
  await expect(count).toHaveText("5s");
  await expect(remaining).toHaveText("5:00");
  await press(page, "Stop");
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
});

test("Space pauses the guide without taking over other controls", async ({ page }) => {
  const { heading, remaining } = await setup(page);
  await press(page, "Start");
  await page.keyboard.press("Space");
  await expect(heading).toHaveText("Get ready");
  await page.clock.fastForward(4_500);
  await page.keyboard.press("Space");
  await expect(heading).toHaveText("Paused");
  await page.clock.fastForward(120_000);
  await expect(remaining).toHaveText("0:56");
  await page.keyboard.press("Space");
  await expect(heading).toHaveText("Breathe in");
  await page.getByRole("button", { name: "Stop" }).press("Space");
  await expect(heading).toHaveText("Breathing");
  await expect(heading).toBeFocused();
});
