import { expect, test } from "@playwright/test";
import { openDesktop, press, sample } from "./desktop";
import { stored } from "./features";

test("first use has one screen and discards the private sample when finished", async ({ page }) => {
  await openDesktop(page, { firstRun: true, model: "missing" });
  const heading = page.getByRole("heading", { name: "Welcome to Lisani" });
  await expect(heading).toBeVisible();
  await expect(page.getByLabel("Speaking language")).toHaveValue("en");
  await press(page, "Download English");
  await expect(page.getByText("Installed on this device")).toBeVisible();
  expect(await stored(page, "studio")).toBeNull();
  expect(await stored(page, "micStarts")).toBeNull();
  await sample(page);
  await expect(heading).toBeVisible();
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await press(page, "Play answer");
  await press(page, "Finish setup");
  await expect.poll(() => stored(page, "studio")).toBe("idle");
  await press(page, "Progress");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await press(page, "Settings");
  await expect(page.getByRole("button", { name: "Run setup again" })).toHaveCount(0);
});

test("first use leaves dictation in Settings and coaching off", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await page.emulateMedia({ colorScheme: "dark" });
  await openDesktop(page, { firstRun: true, mac: true, model: "missing" });
  await page.locator("html").evaluate((root) => root.classList.add("large"));
  await expect(page.getByRole("heading", { name: "Welcome to Lisani" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Finish setup" })).toBeInViewport({ ratio: 1 });
  const coaching = page.getByRole("switch", { name: "Use OpenAI" });
  const dictate = page.getByRole("switch", { name: "Enable dictation" });
  await expect(coaching).toHaveCount(0);
  await expect(page.getByText(/dictation/i)).toHaveCount(0);
  await expect(page.getByLabel("Conversation partner")).toHaveValue("off");
  await expect(page.getByRole("button", { name: "Use key until I quit" })).toHaveCount(0);
  await expect(dictate).toHaveCount(0);
  await press(page, "Finish setup");
  await press(page, "Settings");
  await press(page, "Dictation settings");
  await expect(dictate).not.toBeChecked();
  await expect(page.getByLabel("Global shortcut")).toHaveCount(0);
  await dictate.check();
  await expect(page.getByLabel("Global shortcut")).toHaveValue("letter");
  await expect(page.getByLabel("Write text")).toHaveValue("live");
  for (const key of ["micStarts", "sends", "restores", "inserted"])
    expect(await stored(page, key)).toBeNull();
});

test("a sample with speech but no words offers replay and a full sentence retry", async ({
  page,
}) => {
  await openDesktop(page, { firstRun: true, transcript: "empty" });
  await sample(page);
  await expect(page.getByText(/full English sentence/)).toBeVisible();
  await expect(page.getByText("Speech detected")).toBeVisible();
  await expect(page.getByText(/enter them yourself/)).toHaveCount(0);
  await press(page, "Play answer");
  await press(page, "Close sample");
  await expect(page.getByRole("button", { name: "Test microphone" })).toBeFocused();
  await expect(page.getByText(/full English sentence/)).toHaveCount(0);
});

test("a failed decoder and a silent retry give different microphone guidance", async ({ page }) => {
  await openDesktop(page, { transcript: "unavailable" });
  await press(page, "Settings");
  await sample(page);
  await expect(page.getByText(/couldn’t transcribe this sample/)).toBeVisible();
  await expect(page.getByText(/prepared question|Type what you said/)).toHaveCount(0);
  await page.evaluate(() => sessionStorage.setItem("noSpeech", "true"));
  await sample(page);
  await expect(page.getByText(/enough clear speech/)).toBeVisible();
  await expect(page.getByText(/couldn’t transcribe this sample/)).toHaveCount(0);
  await press(page, "Close sample");
});

test("a missing model offers the download without asking for another sample", async ({ page }) => {
  await openDesktop(page, { firstRun: true, model: "missing" });
  await sample(page);
  await expect(page.getByText(/Download English to transcribe this sample/)).toBeVisible();
  await expect(page.getByText(/full English sentence/)).toHaveCount(0);
  await press(page, "Download English");
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
});

test("a late transcript stays out of a new microphone check", async ({ page }) => {
  await openDesktop(page, { firstRun: true, delayed: "words" });
  await sample(page);
  await expect(page.getByText("Transcribing on this device…")).toBeVisible();
  await press(page, "Close sample");
  await expect.poll(() => stored(page, "studio")).toBe("idle");
  await press(page, "Test microphone");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await expect(page.getByText("Speech detected")).toBeVisible();
  await expect(page.getByText(/checkout is broken/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Play answer" })).toHaveCount(0);
  await press(page, "Finish setup");
  await expect.poll(() => stored(page, "studio")).toBe("idle");
});

test("choosing another input clears the previous error without starting it", async ({ page }) => {
  await openDesktop(page, { firstRun: true, deviceBusy: true });
  await press(page, "Test microphone");
  await expect(page.getByRole("alert")).toContainText("busy");
  await page.getByRole("combobox", { name: "Microphone" }).selectOption("usb");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Test microphone" })).toBeEnabled();
  expect(await stored(page, "micStarts")).toBeNull();
  await press(page, "Test microphone");
  await expect(page.locator(".mic-level").getByText("USB microphone")).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("justOpened", "true"));
  await press(page, "Stop test");
  await expect(page.getByRole("alert")).toContainText("No usable audio yet");
  await expect.poll(() => stored(page, "studio")).toBe("idle");
});

test("restoring access clears the denial without opening the microphone", async ({ page }) => {
  await openDesktop(page, { firstRun: true, denied: true, mac: true });
  await expect(page.getByText(/Access denied/)).toBeVisible();
  await press(page, "Test microphone");
  await expect(page.getByRole("alert")).toContainText("System Settings");
  await page.evaluate(() => {
    sessionStorage.setItem("granted", "true");
    window.dispatchEvent(new Event("focus"));
  });
  await expect(page.getByText("Sample deleted on close.")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await stored(page, "micStarts")).toBeNull();
  await sample(page);
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
});

test("a denied microphone leaves typed practice reachable", async ({ page }) => {
  await openDesktop(page, { firstRun: true, denied: true, mac: true });
  await press(page, "Test microphone");
  await expect(page.getByRole("alert")).toContainText("System Settings");
  await expect.poll(() => stored(page, "studio")).toBe("idle");
  await press(page, "Finish setup");
  await press(page, "Start practice");
  await press(page, "Continue without recording");
  await page.getByRole("textbox").fill("I need help with this.");
  await press(page, "Continue");
  await expect(page.getByText("I need help with this.", { exact: true })).toBeVisible();
});

test("any language keeps replay and timing while disabling English inference", async ({ page }) => {
  await openDesktop(page, { firstRun: true });
  await page.getByLabel("Speaking language").selectOption("any");
  await expect(page.getByText("Offline transcription")).toHaveCount(0);
  await press(page, "Finish setup");
  await page.reload();
  for (const label of ["Start practice", "Start speaking", "Done speaking"])
    await press(page, label);
  await expect(page.getByText("Speech", { exact: true })).toHaveCount(0);
  await press(page, "Timing and delivery");
  await expect(page.getByText("Speech", { exact: true })).toBeVisible();
  await expect(page.getByText("English transcript")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  expect(await stored(page, "preview")).toBeNull();
});

test("window and webview follow the system theme unless overridden", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await openDesktop(page, { firstRun: true });
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(root).toHaveAttribute("data-theme", "light");
  await press(page, "Finish setup");
  await press(page, "Settings");
  await press(page, "Dark");
  await expect(root).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(root).toHaveAttribute("data-theme", "dark");
  await press(page, "Settings");
  await press(page, "Light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(root).toHaveAttribute("data-theme", "light");
  await press(page, "System");
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect.poll(() => stored(page, "nativeTheme")).toBe("system");
});
