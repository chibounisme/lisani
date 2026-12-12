import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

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
  await press(page, "Continue");
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "1280000");
  await expect(page.getByRole("button", { name: "Cancel download" })).toBeInViewport({ ratio: 1 });
  const start = page.getByRole("button", { name: "Start speaking" });
  await expect(start).toBeInViewport({ ratio: 1 });
  const permission = page.getByText(/will ask for permission when you start/);
  await expect(permission).toBeVisible();
  const position = await start.boundingBox();
  await press(page, "Start speaking");
  await expect(permission).toBeHidden();
  await expect(page.getByRole("button", { name: "Done speaking" })).toBeInViewport({ ratio: 1 });
  expect((await page.getByRole("button", { name: "Done speaking" }).boundingBox())?.y).toBe(
    position?.y,
  );
  await press(page, "Done speaking");
  await expect(page.getByRole("heading", { name: "Speech detected" })).toBeVisible();
  await press(page, "Play answer");
  await expect(page.getByText(/Download English in Settings/)).toHaveCount(0);
  await page.clock.runFor(650);
  await expect(page.getByText("Installed on this device")).toBeVisible();
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBe("1");
});

test("cancel from the microphone step and retry without re-recording", async ({ page }) => {
  await startDownload(page);
  await press(page, "Continue");
  await press(page, "Start speaking");
  await press(page, "Done speaking");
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
  await press(page, "Continue");
  await press(page, "Back");
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "1280000");
  await press(page, "Continue");
  await press(page, "Continue");
  await expect(page.getByRole("button", { name: "Cancel download" })).toBeEnabled();
  await press(page, "Finish setup");
  await press(page, "Settings");
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "1280000");
  await press(page, "Today");
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent("test-command", { detail: "dictate" })),
  );
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "1280000");
  await page.clock.runFor(300);
  await expect(page.getByText("Installed on this device")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBeNull();
  await press(page, "Start dictation");
  await press(page, "Cancel dictation");
});

test("switching to Any language keeps cancellation available and skips inference", async ({
  page,
}) => {
  await startDownload(page);
  await page.getByLabel("Speaking language").selectOption("any");
  await expect(page.getByRole("button", { name: "Cancel download" })).toBeEnabled();
  await press(page, "Continue");
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await page.clock.runFor(650);
  await expect(page.getByRole("heading", { name: "Speech detected" })).toBeVisible();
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
  await press(page, "Continue");
  await expect(page.getByText(/didn’t pass verification/)).toBeVisible();
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await press(page, "Download English");
  await press(page, "Try another recording");
  await page.clock.runFor(650);
  await expect(page.getByText("Installed on this device")).toBeVisible();
  await expect(page.getByText(/checkout is broken/)).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("allow-discard")));
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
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
  await press(page, "Continue");
  await expect(page.getByText(/Check your connection/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeInViewport({ ratio: 1 });
  expect(
    await page.getByRole("main").evaluate((main) => main.scrollWidth <= main.clientWidth + 1),
  ).toBe(true);
  await press(page, "Skip setup");
  await press(page, "Settings");
  await expect(page.getByText(/Check your connection/)).toBeVisible();
  await page.evaluate(() => sessionStorage.removeItem("modelOffline"));
  await press(page, "Download English");
  await expect(page.getByText("Installed on this device")).toBeVisible();
  await expect(page.getByText(/Check your connection/)).toHaveCount(0);
});
