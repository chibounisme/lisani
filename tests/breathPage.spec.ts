import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { command, enlargeText, stored } from "./features";

const situation = "Ask my neighbour to water the plants.";

async function prepare(page: Page) {
  await openDesktop(page, { mac: true, denied: true, speech: "unavailable" });
  const draft = page.locator(".today textarea");
  await draft.fill(situation);
  const launcher = page.getByRole("button", { name: "Quick breath", exact: true });
  await expect(launcher).toHaveCount(1);
  const label = page.locator(".breath-label");
  const guide = page.locator("main.breath");
  return { draft, launcher, guide, label };
}

test.afterEach(async ({ page }) => {
  for (const key of ["micPrompt", "checkInput", "micStarts", "studio", "conversationStarts"]) {
    expect(await stored(page, key), key).toBeNull();
  }
});

test("Quick breath expands left from the top right without moving focus or starting", async ({
  page,
}) => {
  const { draft, launcher, guide, label } = await prepare(page);
  await expect(launcher).toBeInViewport({ ratio: 1 });
  await expect(label).toHaveCSS("opacity", "0");
  const idle = await launcher.boundingBox();
  if (!idle) throw new Error("Missing Quick breath launcher");
  const right = idle.x + idle.width;
  const viewportWidth = await page.evaluate(() => innerWidth);
  expect(viewportWidth - right).toBeLessThan(32);
  await expect(launcher).not.toHaveAttribute("aria-haspopup", "dialog");
  expect(idle.y).toBeGreaterThanOrEqual(36);
  expect(idle.y).toBeLessThan(72);
  await launcher.hover();
  await expect(label).toHaveText("Quick breath");
  await expect(label).toHaveCSS("opacity", "1");
  const expanded = await launcher.boundingBox();
  if (!expanded) throw new Error("Missing expanded Quick breath launcher");
  expect(expanded.x).toBeLessThan(idle.x);
  expect(expanded.x + expanded.width).toBeCloseTo(right, 0);
  await expect(guide).toHaveCount(0);
  await expect(draft).toBeFocused();
  await page.mouse.move(0, 0);
  await expect(label).toHaveCSS("opacity", "0");
});

test("Quick breath mirrors with the sidebar hidden and waits for Start on its own page", async ({
  page,
}) => {
  const { draft, launcher, guide } = await prepare(page);
  await command(page, "sidebar");
  await expect(page.getByRole("complementary")).toHaveCount(0);
  await page.locator("html").evaluate((root) => root.setAttribute("dir", "rtl"));
  await expect(launcher).toBeInViewport({ ratio: 1 });
  expect(await launcher.evaluate((button) => button.getBoundingClientRect().left)).toBeLessThan(32);
  const direction = await page
    .locator(".waves")
    .evaluate((element) => getComputedStyle(element).transform);
  await launcher.click();
  await expect(guide.locator(".breath-spread g")).toHaveCSS("transform", direction);
  await expect(guide.locator(".breath-wake g")).toHaveCSS("transform", direction);
  await expect(guide.getByRole("button", { name: "Start", exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".shell")).toHaveCount(0);
  await expect(guide.getByRole("timer")).toHaveCount(0);
  await guide.getByRole("button", { name: "Done" }).click();
  await expect(guide).toHaveCount(0);
  await expect(draft).toHaveValue(situation);
  await expect(page.getByRole("complementary")).toHaveCount(0);
});

test("the guide fills the small window at larger text sizes and Stop restores the draft", async ({
  page,
}) => {
  const time = Date.now();
  await page.clock.install({ time });
  await page.setViewportSize({ width: 760, height: 580 });
  const { draft, launcher, guide } = await prepare(page);
  await page.clock.pauseAt(time + 10_000);
  await enlargeText(page);
  await launcher.click();
  await expect(guide.getByRole("button", { name: "Done" })).toBeInViewport({ ratio: 1 });
  expect(await guide.boundingBox()).toEqual({ x: 0, y: 0, width: 760, height: 580 });
  await expect(page.locator(".shell")).toHaveCount(0);
  await guide.getByRole("button", { name: "Start", exact: true }).click();
  await page.clock.fastForward(4_000);
  const pause = guide.getByRole("button", { name: "Pause" });
  const stop = guide.getByRole("button", { name: "Stop", exact: true });
  await expect(pause).toBeInViewport({ ratio: 1 });
  await expect(stop).toBeInViewport({ ratio: 1 });
  const pauseEnd = await pause.evaluate((button) => button.getBoundingClientRect().right);
  expect(await stop.evaluate((button) => button.getBoundingClientRect().left)).toBeGreaterThan(
    pauseEnd,
  );
  await pause.click();
  await guide.getByRole("button", { name: "Resume" }).click();
  await expect(pause).toBeVisible();
  await stop.click();
  await expect(guide).toHaveCount(0);
  await expect(draft).toHaveValue(situation);
});

test("Enter opens Quick breath and Escape returns keyboard focus without losing the draft", async ({
  page,
}) => {
  const { draft, launcher, guide, label } = await prepare(page);
  await draft.press("Tab");
  await launcher.focus();
  await expect(label).toHaveCSS("opacity", "1");
  await expect(guide).toHaveCount(0);
  await page.keyboard.press("Enter");
  await guide.getByRole("button", { name: "Start", exact: true }).press("Enter");
  await expect(guide.getByRole("heading")).toHaveText("Get ready");
  await page.keyboard.press("Escape");
  await expect(guide).toHaveCount(0);
  await expect(launcher).toBeFocused();
  await expect(draft).toHaveValue(situation);
});

test("the opening animation carries Today’s waves into the breathing page", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const { launcher, guide } = await prepare(page);
  await expect(page.locator(".waves")).toHaveCSS("view-transition-name", "rehearsal-waves");
  await page.evaluate(() => {
    document.addEventListener("animationstart", (event) => {
      if (event.animationName === "breath-expand" || event.animationName === "breath-reveal")
        sessionStorage.setItem(event.animationName, event.pseudoElement);
    });
  });
  await launcher.click();
  await expect(guide.locator(".breath-wave")).toHaveCSS("view-transition-name", "rehearsal-waves");
  await expect.poll(() => stored(page, "breath-reveal")).toMatch(/^::view-transition-old\(/);
  await expect.poll(() => stored(page, "breath-expand")).toMatch(/^::view-transition-new\(/);
  await page.evaluate(() => document.activeViewTransition?.finished);
  await expect(guide.getByRole("timer")).toHaveCount(0);
});

test("the same wave changes color as the clock moves from inhale to exhale", async ({ page }) => {
  const time = Date.now();
  await page.clock.install({ time });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const { launcher, guide } = await prepare(page);
  await launcher.click();
  const wave = guide.locator(".breath-wave");
  const original = await wave.evaluateHandle((element) => element);
  await page.evaluate(() => document.activeViewTransition?.finished);
  await page.clock.pauseAt(time + 30_000);
  await press(page, "Start");
  await expect(guide.getByRole("timer", { name: "Starts in" })).toHaveText("4");
  await expect(wave).toHaveCSS("visibility", "hidden");
  expect(await wave.evaluate((element, before) => element === before, original)).toBe(true);
  await page.clock.fastForward(4_000);
  await expect(wave).toBeVisible();
  expect(await wave.evaluate((element, before) => element === before, original)).toBe(true);
  const clock = guide.getByRole("timer", { name: "Time remaining" });
  async function sample(cue: string, timeLeft: string) {
    await expect(guide.getByRole("heading")).toHaveText(cue);
    await expect(guide.getByRole("timer", { name: "Breath remaining" })).toHaveText("2s");
    await press(page, "Pause");
    await expect(clock).toHaveText(timeLeft);
    return wave.evaluate((element) => {
      const lift = element.querySelector(".breath-lift");
      if (!lift) throw new Error("Missing wave crest");
      const bounds = element.getBoundingClientRect();
      return {
        color: getComputedStyle(element).color,
        position: (lift.getBoundingClientRect().top - bounds.top) / bounds.height,
      };
    });
  }
  await page.clock.fastForward(2_000);
  const inhale = await sample("Breathe in", "0:58");
  await page.clock.fastForward(5_000);
  await expect(clock).toHaveText("0:58");
  await press(page, "Resume");
  await page.clock.fastForward(4_000);
  const exhale = await sample("Breathe out", "0:54");
  expect(exhale.position).toBeCloseTo(inhale.position, 2);
  expect(exhale.color).not.toBe(inhale.color);
  await press(page, "Stop");
});

test("Stop during the countdown returns to the draft with the sidebar still hidden", async ({
  page,
}) => {
  const time = Date.now();
  await page.clock.install({ time });
  const { draft, launcher, guide } = await prepare(page);
  await page.clock.pauseAt(time + 10_000);
  await command(page, "sidebar");
  await expect(page.getByRole("complementary")).toHaveCount(0);
  await launcher.click();
  await press(page, "Start");
  await page.clock.fastForward(2_000);
  await expect(guide.getByRole("timer", { name: "Starts in" })).toHaveText("2");
  const stop = guide.getByRole("button", { name: "Stop", exact: true });
  const corner = await stop.evaluate((button) => {
    const { top, right } = button.getBoundingClientRect();
    return top < innerHeight / 4 && right > innerWidth * 0.75;
  });
  expect(corner).toBe(true);
  await stop.press("Enter");
  await page.clock.fastForward(5_000);
  await expect(guide).toHaveCount(0);
  await expect(page.getByRole("complementary")).toHaveCount(0);
  await expect(draft).toHaveValue(situation);
  await expect(launcher).toBeFocused();
});
