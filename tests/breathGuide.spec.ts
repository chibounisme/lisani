import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { changeVoices, mockVoices, online, us, voiceState } from "./voices";

async function begin(page: Page) {
  const time = Date.now();
  await page.clock.install({ time });
  await openDesktop(page, { denied: true, model: "missing" });
  await page.clock.pauseAt(time + 10_000);
  await press(page, "Quick breath");
  return page.getByRole("heading", { level: 1 });
}

test("a guided minute alternates clear cues even with reduced motion", async ({ page }) => {
  const heading = await begin(page);
  await expect(heading).toHaveText("Let your shoulders settle.");
  await page.clock.fastForward(4_000);
  await expect(heading).toHaveText("Breathe in");
  await expect(page.getByRole("timer")).toHaveText("0:56");
  await page.clock.fastForward(3_999);
  await expect(heading).toHaveText("Breathe in");
  await page.clock.runFor(1);
  await expect(heading).toHaveText("Breathe out");
  await page.clock.fastForward(4_000);
  await expect(heading).toHaveText("Breathe in");
  await page.clock.fastForward(47_999);
  await expect(heading).toHaveText("Breathe out");
  await page.clock.runFor(1);
  await expect(heading).toHaveText("A minute has passed.");
  await press(page, "Another minute");
  await expect(page.getByRole("timer")).toHaveText("1:00");
  await page.clock.fastForward(4_000);
  await expect(heading).toHaveText("Breathe in");
});

test("pause freezes the guide until the speaker chooses to resume", async ({ page }) => {
  const heading = await begin(page);
  await page.clock.fastForward(6_500);
  await press(page, "Pause");
  await expect(heading).toHaveText("Paused");
  await expect(page.getByText(/Breathe normally/)).toBeVisible();
  await page.clock.fastForward(61_000);
  await expect(page.getByRole("timer")).toHaveText("0:54");
  await page.getByRole("button", { name: "Resume" }).focus();
  await page.keyboard.press("Enter");
  await page.clock.fastForward(1_499);
  await expect(heading).toHaveText("Breathe in");
  await page.clock.runFor(1);
  await expect(heading).toHaveText("Breathe out");
  await expect(page.getByRole("button", { name: "Pause" })).toBeFocused();
  await page.clock.fastForward(52_000);
  await expect(heading).toHaveText("A minute has passed.");
});

test("changing pace keeps the remaining time and leaves room for whole breaths", async ({
  page,
}) => {
  const heading = await begin(page);
  await page.clock.fastForward(11_000);
  const pace = page.getByLabel("Breathing pace");
  await pace.selectOption("5");
  await expect(page.getByRole("timer")).toHaveText("0:49");
  await expect(heading).toHaveText("Let your shoulders settle.");
  await page.clock.fastForward(4_000);
  await expect(heading).toHaveText("Breathe in");
  await page.clock.fastForward(5_000);
  await expect(heading).toHaveText("Breathe out");
  await page.clock.fastForward(35_000);
  await expect(heading).toHaveText("At your own pace");
  await page.clock.fastForward(5_000);
  await expect(heading).toHaveText("A minute has passed.");
  await press(page, "Another minute");
  await expect(pace).toHaveValue("5");
  await pace.selectOption("3");
  await page.clock.fastForward(7_000);
  await expect(heading).toHaveText("Breathe out");
  await press(page, "Rest your hands");
  await page.clock.fastForward(8_000);
  await expect(heading).toHaveText("Let your hands rest.");
  await press(page, "Try gentle breathing");
  await expect(page.getByRole("timer")).toHaveText("0:45");
  await expect(heading).toHaveText("Let your shoulders settle.");
});

test("spoken cues follow the guide only by request and stop on pause, rest or exit", async ({
  page,
}) => {
  await mockVoices(page, [online, us]);
  await begin(page);
  await page.evaluate(() => {
    const engine = window.speechSynthesis;
    const speak = engine.speak.bind(engine);
    engine.speak = (line) => {
      sessionStorage.setItem("lastCue", line.text);
      speak(line);
    };
  });
  await page.clock.fastForward(4_000);
  expect(await voiceState(page, "speaking")).toBeNull();
  await press(page, "Spoken cues");
  await expect.poll(() => voiceState(page, "lastCue")).toBe("Breathe in");
  expect(await voiceState(page, "lastVoice")).toBe(us.voiceURI);
  await page.getByLabel("Breathing pace").focus();
  await page.clock.fastForward(4_000);
  await expect.poll(() => voiceState(page, "lastCue")).toBe("Breathe out");
  await expect(page.getByLabel("Breathing pace")).toBeFocused();
  await press(page, "Pause");
  await expect.poll(() => voiceState(page, "speaking")).toBeNull();
  await press(page, "Resume");
  await expect.poll(() => voiceState(page, "speaking")).toBe("true");
  await press(page, "Rest your hands");
  await expect.poll(() => voiceState(page, "speaking")).toBeNull();
  await press(page, "Try gentle breathing");
  await page.clock.fastForward(4_000);
  await expect.poll(() => voiceState(page, "speaking")).toBe("true");
  await page.keyboard.press("Escape");
  await expect.poll(() => voiceState(page, "speaking")).toBeNull();
});

test("an online-only voice stays silent, even if a local voice arrives later", async ({ page }) => {
  await mockVoices(page, [online]);
  const heading = await begin(page);
  await press(page, "Spoken cues");
  await page.clock.runFor(1_600);
  await expect(page.getByText(/No offline English voice/)).toBeVisible();
  await changeVoices(page, [us]);
  await page.clock.fastForward(3_000);
  await expect(heading).toHaveText("Breathe in");
  expect(await voiceState(page, "utterances")).toBeNull();
});

test("a background break cannot start a late voice or keep talking", async ({ page }) => {
  await mockVoices(page, []);
  const heading = await begin(page);
  const leave = () => page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await press(page, "Spoken cues");
  await leave();
  await changeVoices(page, [us]);
  await page.clock.fastForward(4_000);
  await expect(heading).toHaveText("Breathe in");
  expect(await voiceState(page, "utterances")).toBeNull();
  await press(page, "Spoken cues");
  await expect.poll(() => voiceState(page, "speaking")).toBe("true");
  await leave();
  await expect.poll(() => voiceState(page, "speaking")).toBeNull();
  await page.clock.fastForward(4_000);
  await expect(heading).toHaveText("Breathe out");
  expect(await voiceState(page, "utterances")).toBe("1");
});

test("switching pace in the last few seconds skips a cut-off breathing cue", async ({ page }) => {
  const heading = await begin(page);
  await page.clock.fastForward(56_000);
  await page.getByLabel("Breathing pace").selectOption("3");
  await expect(heading).toHaveText("At your own pace");
  await page.clock.fastForward(4_000);
  await expect(heading).toHaveText("A minute has passed.");
});

test("a late voice waits for the next cue and never speaks after a handoff", async ({ page }) => {
  await mockVoices(page, []);
  const heading = await begin(page);
  await page.clock.fastForward(6_000);
  await press(page, "Spoken cues");
  await page.clock.runFor(1_000);
  await changeVoices(page, [us]);
  await page.clock.runFor(999);
  expect(await voiceState(page, "utterances")).toBeNull();
  await page.clock.runFor(1);
  await expect(heading).toHaveText("Breathe out");
  await expect.poll(() => voiceState(page, "utterances")).toBe("1");
  await press(page, "Practice my first line");
  await expect.poll(() => voiceState(page, "speaking")).toBeNull();
  await page.clock.fastForward(60_000);
  expect(await voiceState(page, "utterances")).toBe("1");
});

test("large-text cues, controls and handoffs stay readable in both themes", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ largeText: true })),
  );
  await openDesktop(page);
  await press(page, "Quick breath");
  await page.evaluate(() => {
    document.documentElement.dir = "rtl";
  });
  await page.setViewportSize({ width: 760, height: 580 });
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, contrast: "more" });
    await expect(page.locator("html")).toHaveClass("large");
    await expect(page.locator("html")).toHaveAttribute("data-theme", colorScheme);
    await expect(page.getByRole("button", { name: "1 minute" })).toHaveCSS("direction", "ltr");
    await expect(page.getByRole("button", { name: "Pause" })).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".breath-actions")).toBeInViewport({ ratio: 1 });
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(
      violations.flatMap((issue) => issue.nodes.map((node) => [issue.id, node.target])),
    ).toEqual([]);
  }
});
