import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

test("onboarding verifies a download and a private mic check without retaining it", async ({
  page,
}) => {
  await openDesktop(page, { firstRun: true, model: "missing" });
  await expect(page.getByRole("heading", { name: "Welcome to Lisani" })).toBeVisible();
  await expect(page.getByLabel("Speaking language")).toHaveValue("en");
  await press(page, "Download English");
  await expect(page.getByText("Installed on this device")).toBeVisible();
  await press(page, "Continue");
  await expect(page.getByRole("heading", { name: "Test your microphone" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBeNull();
  await press(page, "Start speaking");
  await expect(page.getByRole("button", { name: "Finish setup", exact: true })).toBeDisabled();
  await expect(page.getByText("Speech detected")).toBeVisible();
  await press(page, "Done speaking");
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await press(page, "Play answer");
  await press(page, "Try another recording");
  await expect(page.getByRole("button", { name: "Finish setup" })).toBeEnabled();
  await press(page, "Finish setup");
  await press(page, "Progress");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await press(page, "Settings");
  await press(page, "Run setup again");
  await expect(page.getByRole("heading", { name: "Welcome to Lisani" })).toBeVisible();
});

test("optional setup keeps external input and coaching off until requested", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await page.emulateMedia({ colorScheme: "dark" });
  await openDesktop(page, { firstRun: true, mac: true, model: "missing" });
  await page.locator("html").evaluate((root) => root.classList.add("large"));
  await expect(page.getByRole("heading", { name: "Welcome to Lisani" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Continue" })).toBeInViewport({ ratio: 1 });
  const coaching = page.getByRole("switch", { name: "Use OpenAI" });
  const insert = page.getByRole("switch", { name: "Insert into the focused text field" });
  await expect(coaching).toHaveCount(0);
  await expect(insert).toHaveCount(0);
  await page.getByText("OpenAI coaching", { exact: true }).press("Enter");
  await expect(coaching).not.toBeChecked();
  await page.getByText("Dictation in other apps", { exact: true }).press("Enter");
  await expect(coaching).toHaveCount(0);
  await expect(page.getByLabel("Global shortcut")).toHaveValue("off");
  await expect(insert).not.toBeChecked();
  await insert.check();
  await expect(page.getByLabel("Write text")).toHaveValue("live");
  await expect(page.getByRole("button", { name: "Continue" })).toBeInViewport({ ratio: 1 });
  await press(page, "Continue");
  await expect(page.getByRole("heading", { name: "Test your microphone" })).toBeFocused();
  await press(page, "Finish setup");
  await press(page, "Settings");
  await press(page, "Dictation settings");
  await expect(insert).toBeChecked();
  for (const key of ["micStarts", "sends", "restores", "inserted"])
    expect(await page.evaluate((name) => sessionStorage.getItem(name), key)).toBeNull();
});

test("a sample with speech but no words offers replay and a full sentence retry", async ({
  page,
}) => {
  await openDesktop(page, { firstRun: true, transcript: "empty" });
  for (const label of ["Continue", "Start speaking", "Done speaking"]) await press(page, label);
  await expect(page.getByText(/full English sentence/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Speech detected" })).toBeVisible();
  await expect(page.getByText(/enter them yourself/)).toHaveCount(0);
  await press(page, "Play answer");
  await press(page, "Try another recording");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
  await expect(page.getByText(/full English sentence/)).toHaveCount(0);
});

test("a failed decoder and a silent retry give different microphone guidance", async ({ page }) => {
  await openDesktop(page, { transcript: "unavailable" });
  for (const label of ["Settings", "Test microphone", "Start speaking", "Done speaking"])
    await press(page, label);
  await expect(page.getByText(/couldn’t transcribe this sample/)).toBeVisible();
  await expect(page.getByText(/prepared question|Type what you said/)).toHaveCount(0);
  await press(page, "Try another recording");
  await page.evaluate(() => sessionStorage.setItem("noSpeech", "true"));
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(page.getByText(/enough clear speech/)).toBeVisible();
  await expect(page.getByText(/couldn’t transcribe this sample/)).toHaveCount(0);
  await press(page, "Back to Settings");
});

test("a missing model offers the download without asking for another sample", async ({ page }) => {
  await openDesktop(page, { firstRun: true, model: "missing" });
  for (const label of ["Continue", "Start speaking", "Done speaking"]) await press(page, label);
  await expect(page.getByText(/Download English to transcribe this sample/)).toBeVisible();
  await expect(page.getByText(/full English sentence/)).toHaveCount(0);
  await press(page, "Download English");
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
});

test("a late transcript stays out of a new microphone check", async ({ page }) => {
  await openDesktop(page, { firstRun: true, delayed: "words" });
  for (const label of ["Continue", "Start speaking", "Done speaking"]) await press(page, label);
  await expect(page.getByText("Transcribing on this device…")).toBeVisible();
  await press(page, "Back");
  expect(await page.evaluate(() => sessionStorage.getItem("studio"))).toBe("idle");
  await press(page, "Continue");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
  await expect(page.getByText(/checkout is broken/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Play answer" })).toHaveCount(0);
  await press(page, "Finish setup");
  expect(await page.evaluate(() => sessionStorage.getItem("studio"))).toBe("idle");
});

test("choosing a new microphone clears the previous input error without starting it", async ({
  page,
}) => {
  await openDesktop(page, { firstRun: true, deviceBusy: true });
  await press(page, "Continue");
  await press(page, "Start speaking");
  await expect(page.getByRole("alert")).toContainText("busy");
  await page.getByRole("combobox", { name: "Microphone" }).selectOption("usb");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBeNull();
  await press(page, "Start speaking");
  await expect(page.locator(".mic-status").getByText("USB microphone")).toBeVisible();
  await press(page, "Cancel recording");
});

test("restoring access clears the denial without opening the microphone", async ({ page }) => {
  await openDesktop(page, { firstRun: true, denied: true, mac: true });
  await press(page, "Continue");
  await expect(page.getByText(/Access denied/)).toBeVisible();
  await press(page, "Start speaking");
  await expect(page.getByRole("alert")).toContainText("System Settings");
  await page.evaluate(() => {
    sessionStorage.setItem("granted", "true");
    window.dispatchEvent(new Event("focus"));
  });
  await expect(page.getByText("Microphone access allowed.")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBeNull();
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
});

test("a denied microphone leaves guided practice and settings reachable", async ({ page }) => {
  await openDesktop(page, { firstRun: true, denied: true, mac: true });
  await press(page, "Continue");
  await expect(page.getByText(/Access denied/)).toBeVisible();
  await press(page, "Start speaking");
  await expect(page.getByRole("alert")).toContainText("System Settings");
  await press(page, "Skip setup");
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
  await press(page, "Skip setup");
  await page.reload();
  for (const label of ["Start practice", "Start speaking", "Done speaking"])
    await press(page, label);
  await expect(page.getByText("Speech", { exact: true })).toHaveCount(0);
  await press(page, "See details");
  await expect(page.getByText("Speech", { exact: true })).toBeVisible();
  await expect(page.getByText("English transcript")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("preview"))).toBeNull();
});

test("the native window and webview follow system changes unless explicitly overridden", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await openDesktop(page, { firstRun: true });
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(root).toHaveAttribute("data-theme", "light");
  await press(page, "Skip setup");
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
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem("nativeTheme")))
    .toBe("system");
});

test("test the current microphone without rerunning setup or keeping a practice", async ({
  page,
}) => {
  await openDesktop(page);
  await press(page, "Settings");
  await press(page, "Test microphone");
  const back = page.getByRole("button", { name: "Back to Settings" });
  await expect(page.getByRole("heading", { name: "Test your microphone" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBeNull();
  await page.getByRole("combobox", { name: "Microphone", exact: true }).selectOption("usb");
  await press(page, "Start speaking");
  await expect(page.locator(".mic-status").getByText("USB microphone")).toBeVisible();
  await expect(back).toBeDisabled();
  await press(page, "Done speaking");
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await back.click();
  await expect(page.getByRole("combobox", { name: "Microphone", exact: true })).toHaveValue("usb");
  await expect(page.getByText(/checkout is broken/)).toHaveCount(0);
  await press(page, "Progress");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
});
