import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

test("starting the mic cancels any queued prompt", async ({ page }) => {
  const time = Date.now();
  await page.clock.install({ time });
  await page.addInitScript(() => {
    const voice = { name: "Local voice", lang: "en-US", localService: true };
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class {} });
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        getVoices: () => [voice],
        speak: () => sessionStorage.setItem("reading", "yes"),
        cancel: () => sessionStorage.removeItem("reading"),
      },
    });
  });
  await openDesktop(page);
  await press(page, "Settings");
  await page.getByRole("switch", { name: "Read prompts aloud automatically" }).check();
  await press(page, "Today");
  await page.clock.pauseAt(time + 10_000);
  await press(page, "Start practice");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(page.getByText("Recording", { exact: true })).toBeVisible();
  await page.clock.runFor(1000);
  expect(await page.evaluate(() => sessionStorage.getItem("reading"))).toBeNull();
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(page.getByText("Read aloud")).toBeVisible();
  await page.clock.runFor(1000);
  expect(await page.evaluate(() => sessionStorage.getItem("reading"))).toBe("yes");
});

test("the microphone shortcut cannot start a recording while an answer is being discarded", async ({
  page,
}) => {
  await openDesktop(page, { delayDiscard: true });
  for (const name of ["Start practice", "Start speaking", "Done speaking", "Redo answer"])
    await press(page, name);
  await page.keyboard.press("ControlOrMeta+Enter");
  await page.evaluate(() => window.dispatchEvent(new Event("allow-discard")));
  await expect(page.getByRole("heading", { name: /two customers/ })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBe("1");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(page.getByRole("button", { name: "Done speaking" })).toBeVisible();
});
