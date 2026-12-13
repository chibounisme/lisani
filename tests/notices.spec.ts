import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { enable, recording } from "./dictate";
import { command, stored } from "./features";
import { mockVoices, us } from "./voices";

async function finish(page: Page) {
  for (const name of ["Start practice", "Start speaking", "Done speaking", "Finish"])
    await press(page, name);
}

test("a save confirmation survives closing practice and opens Progress", async ({ page }) => {
  await openDesktop(page);
  await finish(page);
  await press(page, "Save and finish");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveText("Saved to Progress.");
  await press(page, "View");
  await expect(page.getByRole("heading", { name: "Progress" })).toBeVisible();
  await expect(page.getByText("Saved to Progress.")).toHaveCount(0);
  await press(page, "Clear history");
  await press(page, "Cancel");
  await expect(page.locator(".notice")).toHaveCount(0);
  await press(page, "Clear history");
  await press(page, "Delete all practices");
  await expect(page.locator(".notice")).toHaveText("History cleared.");
});

test("a failed close keeps the saved result inline and never saves twice", async ({ page }) => {
  await openDesktop(page);
  await finish(page);
  await page.getByLabel("Save a summary on this device").uncheck();
  await press(page, "Finish without saving");
  await expect(page.locator(".notice")).toHaveCount(0);
  await finish(page);
  await page.evaluate(() => sessionStorage.setItem("refuseClear", "yes"));
  await press(page, "Save and finish");
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("alert")).toContainText("Couldn’t release audio");
  await expect(sheet.getByRole("status")).toHaveText("Saved to Progress.");
  await expect(page.locator(".notice")).toHaveCount(0);
  await page.evaluate(() => sessionStorage.removeItem("refuseClear"));
  await press(page, "Close practice");
  await press(page, "View");
  await page.getByRole("button", { name: /Ship or wait\?/ }).click();
  await press(page, "Delete");
  await press(page, "Delete practice");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
  await expect(page.locator(".notice")).toHaveText("Practice deleted.");
});

test("a failed background download stays actionable until a verified retry", async ({ page }) => {
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.setViewportSize({ width: 760, height: 580 });
  await page.emulateMedia({ colorScheme: "dark", contrast: "more" });
  await openDesktop(page, { model: "missing" });
  await page.clock.pauseAt(now + 10000);
  await press(page, "Settings");
  await page.getByRole("switch", { name: "Larger text" }).check();
  await press(page, "Download English");
  await press(page, "Today");
  const start = page.getByRole("button", { name: "Start practice" });
  await start.focus();
  await page.evaluate(() => {
    document.documentElement.dir = "rtl";
    sessionStorage.setItem("modelOffline", "true");
  });
  await page.clock.runFor(700);
  const notice = page.locator(".notice");
  await expect(notice.getByRole("alert")).toHaveText("English download failed.");
  await page.clock.runFor(9000);
  await expect(start).toBeFocused();
  await expect(notice).toBeInViewport({ ratio: 1 });
  expect((await notice.boundingBox())?.x).toBeLessThan(24);
  await page.evaluate(() => sessionStorage.removeItem("modelOffline"));
  await press(page, "Retry");
  await expect(notice).toHaveCount(0);
  await page.clock.runFor(700);
  await expect(notice).toHaveText("English is ready to use.");
  await press(page, "Dismiss notification");
  await expect(notice).toHaveCount(0);
});

test("an unavailable saved shortcut leads to the correct setting once", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "lisani.preferences.v1",
      JSON.stringify({ dictation: true, shortcut: "space" }),
    ),
  );
  await openDesktop(page, { mac: true, conflict: true });
  await expect(page.getByRole("alert")).toContainText("Dictation shortcut unavailable");
  await press(page, "Open settings");
  await expect(page.locator(".notice")).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText("couldn’t be registered");
  await page.getByLabel("Global shortcut").selectOption("letter");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await press(page, "Today");
  await expect(page.locator(".notice")).toHaveCount(0);
});

test("an interrupted dictation explains the stop, while Cancel stays quiet", async ({ page }) => {
  await enable(page);
  await command(page, "dictate");
  await recording(page);
  await command(page, "dictation-interrupted");
  await expect(page.getByRole("alert")).toContainText("Dictation stopped");
  expect(await stored(page, "studio")).toBe("idle");
  expect(await stored(page, "inserted")).toBeNull();
  await command(page, "dictate");
  await recording(page);
  await command(page, "dictation-cancel");
  await expect(page.locator(".shell[inert]")).toHaveCount(0);
  await expect(page.locator(".notice")).toHaveCount(0);
  await command(page, "dictation-interrupted");
  await expect(page.locator(".notice")).toHaveCount(0);
});

test("retrying a preferences failure saves the latest choices", async ({ page }) => {
  await openDesktop(page);
  await press(page, "Settings");
  await page.evaluate(() => {
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "lisani.preferences.v1" && !sessionStorage.getItem("writable"))
        throw new DOMException("Storage full");
      save.call(this, key, value);
    };
  });
  await page.getByRole("switch", { name: "Larger text" }).check();
  await press(page, "Dark");
  await press(page, "Today");
  await expect(page.getByRole("alert")).toContainText("Couldn’t save your preferences");
  await page.evaluate(() => sessionStorage.setItem("writable", "yes"));
  await press(page, "Retry save");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/large/);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("a download started in setup waits until practice ends and appears once", async ({ page }) => {
  const now = Date.now();
  await page.clock.install({ time: now });
  await openDesktop(page, { firstRun: true, model: "missing" });
  await page.clock.pauseAt(now + 10000);
  await press(page, "Download English");
  await press(page, "Finish setup");
  await press(page, "Start practice");
  await press(page, "Start speaking");
  await page.clock.runFor(9000);
  const ready = page.getByText("English is ready to use.");
  await expect(ready).toHaveCount(0);
  await press(page, "Done speaking");
  await press(page, "Finish");
  await page.getByLabel("Save a summary on this device").uncheck();
  await press(page, "Finish without saving");
  await expect(ready).toBeVisible();
  await page.clock.runFor(4100);
  await expect(ready).toHaveCount(0);
  await press(page, "Settings");
  await expect(page.getByText("Installed on this device")).toBeVisible();
  await expect(ready).toHaveCount(0);
});

test("download messages wait for playback and dialogs and stay while in use", async ({ page }) => {
  const now = Date.now();
  await page.clock.install({ time: now });
  await mockVoices(page, [us]);
  await openDesktop(page, { model: "missing" });
  await page.clock.pauseAt(now + 10000);
  for (const label of ["Settings", "Download English", "Voice", "Preview voice"])
    await press(page, label);
  const notice = page.locator(".notice");
  await page.clock.runFor(6000);
  await expect(notice).toHaveCount(0);
  await press(page, "Stop reading");
  await expect(notice).toHaveText("English is ready to use.");
  await command(page, "about");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.clock.runFor(6000);
  await expect(notice).toHaveCount(0);
  await page.keyboard.press("Escape");
  await notice.hover();
  await page.clock.runFor(5000);
  await notice.getByRole("button").focus();
  await page.mouse.move(5, 5);
  await page.clock.runFor(5000);
  await expect(notice).toBeVisible();
  await page.keyboard.press("Tab");
  await page.clock.runFor(4100);
  await expect(notice).toHaveCount(0);
});

test("inline downloads and cancellations stay quiet, removal requires confirmation", async ({
  page,
}) => {
  const now = Date.now();
  await page.clock.install({ time: now });
  await openDesktop(page, { model: "missing" });
  await page.clock.pauseAt(now + 10000);
  for (const label of ["Settings", "Download English", "Cancel download", "Today"])
    await press(page, label);
  const notice = page.locator(".notice");
  await page.clock.runFor(700);
  await expect(notice).toHaveCount(0);
  await press(page, "Settings");
  await press(page, "Download English");
  await page.clock.runFor(700);
  await expect(page.getByText("Installed on this device")).toBeVisible();
  await expect(notice).toHaveCount(0);
  await press(page, "Remove English");
  await press(page, "Keep English");
  await expect(notice).toHaveCount(0);
  await press(page, "Remove English");
  await press(page, "Remove download");
  await expect(notice).toHaveText("English model removed.");
  await press(page, "Download English");
  await page.clock.runFor(700);
  await expect(page.getByText("Installed on this device")).toBeVisible();
  await expect(notice).toHaveCount(0);
});

test("dismissing with the keyboard leaves the next message on its own timer", async ({ page }) => {
  const now = Date.now();
  await page.clock.install({ time: now });
  await openDesktop(page, { model: "missing" });
  await page.clock.pauseAt(now + 10000);
  await press(page, "Settings");
  await press(page, "Download English");
  await press(page, "Today");
  await page.clock.runFor(700);
  await page.getByRole("button", { name: "Dismiss notification" }).focus();
  await page.keyboard.press("Enter");
  const notice = page.locator(".notice");
  await expect(notice).toHaveCount(0);
  for (const label of ["Settings", "Remove English", "Remove download"]) await press(page, label);
  await expect(notice).toHaveText("English model removed.");
  await page.clock.runFor(4100);
  await expect(notice).toHaveCount(0);
});
