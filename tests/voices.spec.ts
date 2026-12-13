import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { command } from "./features";
import { changeVoices, mockVoices, online, other, uk, unknown, us, voiceState } from "./voices";

async function answer(page: Page, words: string) {
  await press(page, "Continue without recording");
  await page.getByRole("dialog").getByRole("textbox").fill(words);
  await press(page, "Continue");
}

test("a repeated question and the caller’s final reply use the selected voice", async ({
  page,
}) => {
  await mockVoices(page, [us, uk]);
  await openDesktop(page);
  await press(page, "Settings");
  await press(page, "Voice");
  await page.getByLabel("English voice", { exact: true }).selectOption(uk.voiceURI);
  await press(page, "Practice");
  await press(page, "Practice call");
  await press(page, "Test");
  await answer(page, "Could I reschedule?");
  await press(page, "Repeat question");
  await press(page, "Read aloud");
  await expect.poll(() => voiceState(page, "lastVoice")).toBe(uk.voiceURI);
  await press(page, "Hear available times");
  await expect.poll(() => voiceState(page, "speaking")).toBeNull();
  const offer = await page.locator(".caller-message").innerText();
  const [, day, time] = /I have (\w+) at \d+ am or (\d+ pm)/.exec(offer) ?? [];
  if (!day || !time) throw new Error("Expected an offer with two times.");
  await answer(page, time);
  await press(page, "Continue call");
  await answer(page, `${day} at ${time}.`);
  await press(page, "Continue call");
  await expect(page.getByText(/You’re booked for/)).toBeVisible();
  await press(page, "Read aloud");
  await expect.poll(() => voiceState(page, "utterances")).toBe("2");
  expect(await voiceState(page, "lastVoice")).toBe(uk.voiceURI);
});

test("a webview without speech synthesis keeps the microphone and text available", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "speechSynthesis", { value: undefined }),
  );
  await openDesktop(page);
  await press(page, "Settings");
  await press(page, "Voice");
  await expect(page.getByLabel("English voice", { exact: true })).toBeDisabled();
  await press(page, "Today");
  await press(page, "Start practice");
  await press(page, "Read aloud");
  await expect(page.getByText(/No offline English voice/)).toBeVisible();
  await press(page, "Start speaking");
  await expect(page.getByRole("button", { name: "Done speaking" })).toBeVisible();
});

test("a refused voice list leaves Settings usable", async ({ page }) => {
  await mockVoices(page, [us]);
  await openDesktop(page);
  await page.evaluate(() => {
    window.speechSynthesis.getVoices = () => {
      throw new DOMException("Unavailable", "NotAllowedError");
    };
  });
  await press(page, "Settings");
  await press(page, "Voice");
  await expect(page.getByLabel("English voice", { exact: true })).toBeDisabled();
  await expect(page.getByLabel("Reading speed")).toBeEnabled();
  expect(await voiceState(page, "utterances")).toBeNull();
});

test("a late voice list never plays by itself and a missing choice stays local", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await page.emulateMedia({ colorScheme: "dark" });
  await mockVoices(page, []);
  await openDesktop(page);
  await press(page, "Settings");
  await page.getByRole("switch", { name: "Larger text" }).check();
  await press(page, "Voice");
  const select = page.getByLabel("English voice", { exact: true });
  await expect(select).toBeDisabled();
  await changeVoices(page, [online, other]);
  await expect(page.getByText(/No local English voice/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Preview voice" })).toHaveCount(0);
  await changeVoices(page, [us, uk, online]);
  await select.selectOption(uk.voiceURI);
  const longName = { ...us, name: "Avery (English, United States, Enhanced)" };
  await changeVoices(page, [longName, { ...uk, localService: false }]);
  await expect(page.getByText(/Using Avery .* · en-US for now/)).toBeVisible();
  expect(await page.locator("main").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await voiceState(page, "utterances")).toBeNull();
  await press(page, "Preview voice");
  await expect.poll(() => voiceState(page, "lastVoice")).toBe(us.voiceURI);
  await changeVoices(page, [online, other]);
  await expect(select).toBeDisabled();
  await expect.poll(() => voiceState(page, "speaking")).toBeNull();
  await changeVoices(page, [uk, us]);
  await expect(select).toHaveValue(uk.voiceURI);
  expect(await voiceState(page, "utterances")).toBe("1");
});

test("playback stays off when the engine substitutes a remote voice", async ({ page }) => {
  await mockVoices(page, [us]);
  await openDesktop(page);
  await page.evaluate((substitute) => {
    Object.defineProperty(SpeechSynthesisUtterance.prototype, "voice", {
      set: () => undefined,
      get: () => substitute,
    });
  }, online);
  await press(page, "Start practice");
  await press(page, "Read aloud");
  await expect(page.getByText(/No offline English voice/)).toBeVisible();
  expect(await voiceState(page, "utterances")).toBeNull();
});

test("a delayed local voice reads only a requested line and never restarts after the mic opens", async ({
  page,
}) => {
  const time = Date.now();
  await page.clock.install({ time });
  await mockVoices(page, []);
  await openDesktop(page);
  await page.clock.pauseAt(time + 10_000);
  await press(page, "Start practice");
  await press(page, "Read aloud");
  await changeVoices(page, [online, other]);
  expect(await voiceState(page, "utterances")).toBeNull();
  await changeVoices(page, [online, uk]);
  await expect.poll(() => voiceState(page, "lastVoice")).toBe(uk.voiceURI);
  await press(page, "Stop reading");
  await changeVoices(page, []);
  await press(page, "Read aloud");
  await press(page, "Start speaking");
  await changeVoices(page, [us]);
  await page.clock.runFor(2000);
  expect(await voiceState(page, "utterances")).toBe("1");
  expect(await voiceState(page, "speaking")).toBeNull();
});

test("a remote-only list leaves a written prompt and never starts a late voice", async ({
  page,
}) => {
  const time = Date.now();
  await page.clock.install({ time });
  await mockVoices(page, [online, other]);
  await openDesktop(page);
  await page.clock.pauseAt(time + 10_000);
  await press(page, "Start practice");
  await press(page, "Read aloud");
  await page.clock.runFor(2000);
  await expect(page.getByText(/No offline English voice/)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await changeVoices(page, [us]);
  await page.clock.runFor(500);
  expect(await voiceState(page, "utterances")).toBeNull();
  await press(page, "Read aloud");
  await expect.poll(() => voiceState(page, "lastVoice")).toBe(us.voiceURI);
});

test("an opted-in caller uses the chosen voice, never a remote namesake", async ({ page }) => {
  const time = Date.now();
  await page.clock.install({ time });
  await mockVoices(page, [us, uk, online]);
  await openDesktop(page);
  await press(page, "Settings");
  await press(page, "Voice");
  await page.getByLabel("English voice", { exact: true }).selectOption(uk.voiceURI);
  await page.getByRole("switch", { name: "Read prompts aloud automatically" }).check();
  await page.clock.pauseAt(time + 10_000);
  expect(await voiceState(page, "utterances")).toBeNull();
  await press(page, "Practice");
  await press(page, "Practice call");
  await page.clock.runFor(250);
  await expect.poll(() => voiceState(page, "lastVoice")).toBe(uk.voiceURI);
  await press(page, "Stop reading");
  await changeVoices(page, [us, { ...uk, localService: false }]);
  await press(page, "Read aloud");
  await expect.poll(() => voiceState(page, "lastVoice")).toBe(us.voiceURI);
  await press(page, "Start speaking");
  expect(await voiceState(page, "speaking")).toBeNull();
});

test("choose an offline voice after setup and preview it without enabling automatic prompts", async ({
  page,
}) => {
  await mockVoices(page, [online, us, other, uk, unknown]);
  await openDesktop(page, { firstRun: true });
  for (const choice of ["Continue", "Finish setup", "Settings", "Voice"]) await press(page, choice);
  const select = page.getByLabel("English voice", { exact: true });
  await expect(select).toBeEnabled();
  await expect(select.locator("option")).toHaveCount(3);
  await expect(select).not.toContainText(/Remote|Camille/);
  await select.selectOption(uk.voiceURI);
  expect(await voiceState(page, "utterances")).toBeNull();
  await press(page, "Preview voice");
  await expect.poll(() => voiceState(page, "lastVoice")).toBe(uk.voiceURI);
  await press(page, "Stop reading");
  expect(await voiceState(page, "speaking")).toBeNull();
  await page.reload();
  await press(page, "Settings");
  await press(page, "Voice");
  await expect(select).toHaveValue(uk.voiceURI);
  await expect(
    page.getByRole("switch", { name: "Read prompts aloud automatically" }),
  ).not.toBeChecked();
  await page.getByLabel("Reading speed").selectOption("0.8");
  await press(page, "Preview voice");
  await expect.poll(() => voiceState(page, "voiceRate")).toBe("0.8");
  await press(page, "Today");
  expect(await voiceState(page, "speaking")).toBeNull();
  await press(page, "Start practice");
  await press(page, "Read aloud");
  await expect.poll(() => voiceState(page, "utterances")).toBe("3");
  expect(await voiceState(page, "lastVoice")).toBe(uk.voiceURI);
  expect(await voiceState(page, "voiceRate")).toBe("0.8");
  await press(page, "Start speaking");
  expect(await voiceState(page, "speaking")).toBeNull();
});

test("a private rehearsal is spoken only by request and stops before a typed answer", async ({
  page,
}) => {
  const time = Date.now();
  await page.clock.install({ time });
  await mockVoices(page, [us]);
  await openDesktop(page);
  await press(page, "Settings");
  await press(page, "Voice");
  await page.getByRole("switch", { name: "Read prompts aloud automatically" }).check();
  await page.clock.pauseAt(time + 10_000);
  await command(page, "rehearsal");
  await page.getByLabel("What’s happening?").fill("A visitor is arriving.");
  await page.getByLabel("Who’s listening?").fill("a teammate");
  await page.getByLabel("What do you want to happen?").fill("Arrange a desk.");
  await press(page, "Begin rehearsal");
  await page.clock.runFor(500);
  expect(await voiceState(page, "utterances")).toBeNull();
  await press(page, "Read aloud");
  await expect.poll(() => voiceState(page, "speaking")).toBe("true");
  await press(page, "Continue without recording");
  expect(await voiceState(page, "speaking")).toBeNull();
});
