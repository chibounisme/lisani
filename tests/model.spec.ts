import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { command } from "./features";

async function startDownload(page: Page) {
  const time = Date.now();
  await page.clock.install({ time });
  await openDesktop(page, { firstRun: true, model: "missing" });
  await page.clock.pauseAt(time + 10_000);
  await press(page, "Download English");
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "1280000");
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test("microphone check and playback work before the English download finishes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await startDownload(page);
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "1280000");
  await expect(page.getByRole("button", { name: "Cancel download" })).toBeInViewport({ ratio: 1 });
  const start = page.getByRole("button", { name: "Test microphone" });
  await expect(start).toBeInViewport({ ratio: 1 });
  const ready = page.getByText("Sample deleted on close.");
  await expect(ready).toBeVisible();
  const position = await start.boundingBox();
  await press(page, "Test microphone");
  await expect(ready).toBeHidden();
  await expect(page.getByRole("button", { name: "Stop test" })).toBeInViewport({ ratio: 1 });
  expect((await page.getByRole("button", { name: "Stop test" }).boundingBox())?.y).toBe(
    position?.y,
  );
  await press(page, "Stop test");
  await expect(page.getByText("Speech detected")).toBeVisible();
  await press(page, "Play answer");
  await expect(page.getByText(/Download English in Settings/)).toHaveCount(0);
  await page.clock.runFor(650);
  await expect(page.getByText("Installed on this device")).toBeVisible();
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBe("1");
});

test("cancel the download during the test and retry without re-recording", async ({ page }) => {
  await startDownload(page);
  await press(page, "Test microphone");
  await press(page, "Stop test");
  await press(page, "Cancel download");
  await expect(page.getByText("Download cancelled.")).toBeVisible();
  await page.clock.runFor(800);
  await expect(page.getByRole("button", { name: "Play answer" })).toBeEnabled();
  await expect(page.getByText(/checkout is broken/)).toHaveCount(0);
  await press(page, "Download English");
  await page.clock.runFor(650);
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
});

test("one download follows the speaker through setup, Settings and dictation", async ({ page }) => {
  await startDownload(page);
  await page.clock.runFor(350);
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "1280000");
  await expect(page.getByRole("button", { name: "Cancel download" })).toBeEnabled();
  await press(page, "Finish setup");
  await press(page, "Settings");
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "1280000");
  await press(page, "Dictation settings");
  await page.getByRole("switch", { name: "Enable dictation" }).check();
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "1280000");
  await page.clock.runFor(300);
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBeNull();
  await command(page, "dictate");
  await expect(page.locator(".shell[inert]")).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("micStarts"))).toBe("1");
  await command(page, "dictation-cancel");
  await expect(page.locator(".shell[inert]")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("studio"))).toBe("idle");
});

test("switching to Any language keeps cancellation available and skips inference", async ({
  page,
}) => {
  await startDownload(page);
  await page.getByLabel("Speaking language").selectOption("any");
  await expect(page.getByRole("button", { name: "Cancel download" })).toBeEnabled();
  await press(page, "Test microphone");
  await press(page, "Stop test");
  await page.clock.runFor(650);
  await expect(page.getByText("Speech detected")).toBeVisible();
  await expect(page.getByText(/checkout is broken/)).toHaveCount(0);
  await expect(page.getByRole("progressbar")).toHaveCount(0);
});

test("a damaged model leaves recording available and a discarded take stays discarded", async ({
  page,
}) => {
  const time = Date.now();
  await page.clock.install({ time });
  await openDesktop(page, { firstRun: true, model: "damaged", delayDiscard: true });
  await page.clock.pauseAt(time + 10_000);
  await expect(page.getByText(/didn’t pass verification/)).toBeVisible();
  await press(page, "Test microphone");
  await press(page, "Stop test");
  await press(page, "Download English");
  await press(page, "Test microphone");
  await expect(page.getByText("Connecting microphone…")).toBeVisible();
  await press(page, "Stop test");
  await page.clock.runFor(650);
  await expect(page.getByText("Installed on this device")).toBeVisible();
  await expect(page.getByText(/checkout is broken/)).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("allow-discard")));
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBe("1");
  await expect(page.getByRole("button", { name: "Test microphone" })).toBeEnabled();
});

test("a failed English download is still actionable after leaving setup", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page, { firstRun: true, model: "missing" });
  await page.evaluate(() => {
    document.documentElement.dir = "rtl";
    document.documentElement.style.fontSize = "120%";
    sessionStorage.setItem("modelOffline", "true");
  });
  await press(page, "Download English");
  await expect(page.getByText(/Check your connection/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Test microphone" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Test microphone" })).toBeInViewport({ ratio: 1 });
  expect(
    await page.getByRole("main").evaluate((main) => main.scrollWidth <= main.clientWidth + 1),
  ).toBe(true);
  await press(page, "Finish setup");
  await press(page, "Settings");
  await expect(page.getByText(/Check your connection/)).toBeVisible();
  await page.evaluate(() => sessionStorage.removeItem("modelOffline"));
  await press(page, "Download English");
  await expect(page.getByText("Installed on this device")).toBeVisible();
  await expect(page.getByText(/Check your connection/)).toHaveCount(0);
});
