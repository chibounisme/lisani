import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { expectStableBox } from "./layout";
import { mockVoices, us, voiceState } from "./voices";

test("starting the mic cancels any queued prompt", async ({ page }) => {
  const time = Date.now();
  await page.clock.install({ time });
  await mockVoices(page, [us]);
  await openDesktop(page);
  await press(page, "Settings");
  await press(page, "Voice");
  await page.getByRole("switch", { name: "Read prompts aloud automatically" }).check();
  await press(page, "Today");
  await page.clock.pauseAt(time + 10_000);
  await press(page, "Start practice");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(page.getByText("Recording", { exact: true })).toBeVisible();
  await page.clock.runFor(1000);
  expect(await voiceState(page, "speaking")).toBeNull();
  await page.keyboard.press("ControlOrMeta+Enter");
  await press(page, "Ask a follow-up");
  await expect(page.getByText("Read aloud")).toBeVisible();
  await page.clock.runFor(1000);
  expect(await voiceState(page, "speaking")).toBe("true");
});

test("the microphone shortcut cannot start a recording while an answer is being discarded", async ({
  page,
}) => {
  await openDesktop(page, { delayDiscard: true });
  for (const name of [
    "Start practice",
    "Start speaking",
    "Done speaking",
    "Ask a follow-up",
    "Discard and redo",
  ])
    await press(page, name);
  await page.keyboard.press("ControlOrMeta+Enter");
  await page.evaluate(() => window.dispatchEvent(new Event("allow-discard")));
  await expect(page.getByRole("heading", { name: /two customers/ })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBe("1");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(page.getByRole("button", { name: "Done speaking" })).toBeVisible();
});

for (const delayed of ["clipping", "words"] as const) {
  test(`a correction survives late ${delayed} and keeps the selected question`, async ({
    page,
  }) => {
    await openDesktop(page, { delayed });
    for (const action of [
      "Start practice",
      "Start speaking",
      "Done speaking",
      "Enter what you said",
    ])
      await press(page, action);
    const correction = "We should test the payment system again.";
    await page.getByLabel("What you said").fill(correction);
    await press(page, "Use correction");
    await press(page, "Ask a follow-up");
    await press(page, "Use a prepared question");
    const prompt = page.getByRole("heading", { level: 1 });
    const prepared = await prompt.innerText();
    await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
    if (delayed === "clipping")
      await expect(page.getByText(/reached the microphone limit/)).toBeVisible();
    await expect(prompt).toHaveText(prepared);
    await press(page, "Edit transcript");
    await expect(page.getByLabel("What you said")).toHaveValue(correction);
  });
}

test("unmounting the first player cannot stop a newer replay", async ({ page }) => {
  await openDesktop(page, { delayStop: true });
  for (const name of [
    "Start practice",
    "Start speaking",
    "Done speaking",
    "Ask a follow-up",
    "Start speaking",
    "Done speaking",
    "Answer",
    "Play answer",
    "Follow-up",
    "Play answer",
  ])
    await press(page, name);
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-stop")));
  await press(page, "Timing and delivery");
  await expect(page.getByRole("slider")).toHaveValue("1200");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
});

test("compare the same time on two takes without copying the mark", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page, { shorterRetry: true });
  const record = async () => {
    await press(page, "Start speaking");
    await press(page, "Done speaking");
  };
  await press(page, "Start practice");
  await record();
  await press(page, "Ask a follow-up");
  await record();
  await press(page, "Answer");
  const slider = page.getByRole("slider");
  for (let i = 0; i < 10; i++) await slider.press("ArrowRight");
  await press(page, "Mark this moment");
  await press(page, "Follow-up");
  await slider.press("End");
  await press(page, "Mark this moment");
  await press(page, "Try another take");
  await record();
  await press(page, "Ask a follow-up");
  await record();
  await press(page, "Take 2 · Answer");
  await expect(slider).toHaveValue("0");
  await page.getByRole("button", { name: "Timing and delivery" }).scrollIntoViewIfNeeded();
  const details = await page.getByRole("button", { name: "Timing and delivery" }).boundingBox();
  const finish = await page.getByRole("button", { name: "Finish" }).boundingBox();
  if (!details || !finish) throw new Error("Missing review controls");
  expect(details.y + details.height).toBeLessThan(finish.y);
  await press(page, "Play at the other take’s mark · 0:01");
  await expect(slider).toHaveValue("700");
  await expect(page.getByRole("button", { name: "Remove mark" })).toHaveCount(0);
  await press(page, "Take 2 · Follow-up");
  await expect(page.getByText("This take ends before the other mark at 0:16.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Play at the other/ })).toHaveCount(0);
});

test("losing the output leaves the take ready for another try", async ({ page }) => {
  await openDesktop(page, { outputLost: true });
  for (const name of ["Start practice", "Start speaking", "Done speaking", "Play answer"])
    await press(page, name);
  await expect(page.getByRole("alert")).toContainText("Check your output device");
  await press(page, "Play answer");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await expect(page.getByRole("slider")).toHaveValue("500");
});

test("switch inputs for the open practice without replacing the saved preference", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page, { deviceBusy: true });
  await press(page, "Start practice");
  await press(page, "Start speaking");
  await expect(page.getByRole("alert")).toContainText("busy");
  await page.getByRole("combobox", { name: "Microphone for this practice" }).selectOption("usb");
  const prompt = page.getByRole("heading", { level: 1 });
  const before = await prompt.boundingBox();
  const button = page.locator(".recorder .primary");
  const buttonBefore = await button.boundingBox();
  for (let turn = 0; turn < 2; turn++) {
    await press(page, "Start speaking");
    await expect(page.getByRole("combobox")).toHaveCount(0);
    if (turn === 0) {
      await expectStableBox(prompt, before);
      await expectStableBox(button, buttonBefore);
      await expect(page.getByRole("alert")).toHaveCount(0);
    }
    await press(page, "Done speaking");
    if (turn === 0) await press(page, "Ask a follow-up");
  }
  await expect(page.getByRole("heading", { name: "Listen back" })).toBeVisible();
  await press(page, "End practice");
  await press(page, "Discard session");
  await press(page, "Settings");
  await expect(page.getByRole("combobox", { name: "Microphone" })).toHaveValue("");
});

test("an input reconnected while Settings is open becomes selectable", async ({ page }) => {
  await openDesktop(page);
  await press(page, "Settings");
  const mic = page.getByRole("combobox", { name: "Microphone", exact: true });
  await mic.selectOption("usb");
  for (const connected of ["no", "yes"]) {
    await page.evaluate((value) => {
      sessionStorage.setItem("connected", value);
      window.dispatchEvent(new Event("focus"));
    }, connected);
    await expect(mic.locator("option:checked")).toHaveText(
      connected === "no" ? "Disconnected input" : "USB microphone",
    );
  }
});
