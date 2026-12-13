import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { mockVoices, us, voiceState } from "./voices";

test("a silent input can be replaced without abandoning the first take", async ({ page }) => {
  await openDesktop(page);
  await page.evaluate(() => sessionStorage.setItem("noSpeech", "true"));
  for (const name of ["Start practice", "Start speaking", "Done speaking"]) await press(page, name);
  await expect(page.getByText(/enough clear speech/)).toBeVisible();
  await expect(page.getByText(/Could a teammate repeat your decision/)).toHaveCount(0);
  await press(page, "Try another take");
  const input = page.getByLabel("Microphone for this practice");
  await expect(input).toBeVisible();
  await input.selectOption("usb");
  await page.evaluate(() => sessionStorage.removeItem("noSpeech"));
  await press(page, "Start speaking");
  await expect(page.getByText("USB microphone")).toBeVisible();
  await press(page, "Done speaking");
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await press(page, "Take 1 · Answer");
  await expect(page.getByText(/enough clear speech/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Play answer" })).toBeEnabled();
});

test("a late missing-file reply recovers when English finished installing first", async ({
  page,
}) => {
  const now = Date.now();
  await page.clock.install({ time: now });
  await openDesktop(page, { model: "missing", delayed: "words" });
  await page.clock.pauseAt(now + 10_000);
  for (const name of [
    "Settings",
    "Download English",
    "Today",
    "Start practice",
    "Start speaking",
    "Done speaking",
  ])
    await press(page, name);
  await expect(page.getByText(/Transcribing on this device/)).toBeVisible();
  await page.clock.runFor(650);
  await expect
    .poll(async () => {
      await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
      return page.getByText(/checkout is broken/).isVisible();
    })
    .toBe(true);
  await expect(page.getByText(/Download English in Settings/)).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBe("1");
});

test("redoing a clipped call turn still offers an input change after discarding it", async ({
  page,
}) => {
  await openDesktop(page, { delayed: "clipping" });
  for (const name of ["Practice", "Practice call", "Start speaking", "Done speaking"])
    await press(page, name);
  await expect(page.getByRole("status")).toHaveText("Checking your recording…");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await expect(page.getByText(/microphone limit/)).toBeVisible();
  await press(page, "Redo this turn");
  await expect(page.getByLabel("Microphone for this practice")).toBeVisible();
});

test("a model installed after speaking transcribes the same answer", async ({ page }) => {
  await openDesktop(page, { model: "missing" });
  for (const name of ["Start practice", "Start speaking", "Done speaking", "Download English"])
    await press(page, name);
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Download English" })).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBe("1");
  await press(page, "Ask a follow-up");
  await expect(page.getByRole("heading", { name: /checkout before deciding/ })).toBeVisible();
});

test("installing a model cannot replace words supplied during the download", async ({ page }) => {
  await openDesktop(page, { model: "missing", delayed: "words" });
  for (const name of ["Start practice", "Start speaking", "Done speaking"]) await press(page, name);
  await expect(page.getByText(/Transcribing on this device/)).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await press(page, "Download English");
  await press(page, "Enter what you said");
  await page.getByLabel("What you said").fill("I need to check the return policy.");
  await press(page, "Use correction");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await expect(page.getByText("I need to check the return policy.")).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
});

async function startDownloadAndFollowUp(page: Page) {
  const now = Date.now();
  await page.clock.install({ time: now });
  await mockVoices(page, [us]);
  await openDesktop(page, { model: "missing", delayed: "words" });
  await press(page, "Settings");
  await press(page, "Voice");
  await page.getByRole("switch", { name: "Read prompts aloud automatically" }).check();
  await press(page, "Today");
  await page.clock.pauseAt(now + 10_000);
  for (const name of ["Start practice", "Start speaking", "Done speaking"]) await press(page, name);
  await expect(page.getByText(/Transcribing on this device/)).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await press(page, "Download English");
  await press(page, "Ask a follow-up");
  await expect(page.getByRole("heading", { name: "What would change your mind?" })).toBeVisible();
}

test("a background download keeps the current question and recording controls", async ({
  page,
}) => {
  await startDownloadAndFollowUp(page);
  await press(page, "Start speaking");
  const question = page.getByRole("heading", { name: "What would change your mind?" });
  await expect(question).toBeVisible();
  await page.clock.runFor(1000);
  await expect(page.getByRole("log", { name: "Live transcript" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Done speaking" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await expect(page.getByText("Edit transcript")).toBeAttached();
  await page.clock.runFor(300);
  await expect(question).toBeVisible();
  expect(await voiceState(page, "utterances")).toBeNull();
  await press(page, "Cancel recording");
  await expect(page.getByRole("heading", { name: /checkout before deciding/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
});

test("a background download cannot interrupt a typed reply with a new spoken question", async ({
  page,
}) => {
  await startDownloadAndFollowUp(page);
  await press(page, "Continue without recording");
  await page.getByRole("dialog").getByRole("textbox").fill("A successful payment.");
  await page.clock.runFor(1000);
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await expect(page.getByText("Edit transcript")).toBeAttached();
  await page.clock.runFor(300);
  expect(await voiceState(page, "utterances")).toBeNull();
  await expect(page.locator("h1")).toHaveText("What would change your mind?");
  await press(page, "Continue");
  await expect(page.getByText("A successful payment.")).toBeVisible();
});
