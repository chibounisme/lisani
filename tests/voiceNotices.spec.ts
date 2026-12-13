import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { stored } from "./features";

async function selectLocal(page: Page, status?: "damaged" | "installed") {
  await page.setViewportSize({ width: 760, height: 580 });
  await page.emulateMedia({ colorScheme: "dark", contrast: "more" });
  await openDesktop(page, { firstRun: true });
  if (status) await page.evaluate((value) => sessionStorage.setItem("localVoice", value), status);
  await page.locator("html").evaluate((root) => {
    root.classList.add("large");
    root.setAttribute("dir", "rtl");
  });
  await page
    .getByRole("combobox", { name: "Conversation partner", exact: true })
    .selectOption("local");
}

async function prepare(page: Page) {
  await selectLocal(page);
  await page.evaluate(() => sessionStorage.setItem("delayLocalVoice", "yes"));
  await press(page, "Download voice");
  await expect(page.getByRole("progressbar", { name: "Local voice download" })).toBeVisible();
}

for (const failed of [false, true])
  test(`local voice completes out of view${failed ? " after a retry" : ""}`, async ({ page }) => {
    await prepare(page);
    await press(page, "Finish setup");
    await page.evaluate((fail) => {
      if (fail) sessionStorage.setItem("failLocalVoice", "yes");
      sessionStorage.removeItem("delayLocalVoice");
      window.dispatchEvent(new Event("install-local-voice"));
    }, failed);
    const notice = page.locator(".notice");
    if (failed) {
      await expect(notice.getByRole("alert")).toHaveText("Local voice download failed.");
      await expect(notice).toBeInViewport({ ratio: 1 });
      await page.evaluate(() => sessionStorage.removeItem("failLocalVoice"));
      await press(page, "Retry");
    }
    await expect(notice.getByRole("status")).toContainText("Local voice installed.");
    await expect(notice).toBeInViewport({ ratio: 1 });
    await press(page, "Settings");
    await press(page, "Conversation");
    await expect(notice).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Remove local voice" })).toBeVisible();
    expect(await stored(page, "micStarts")).toBeNull();
    expect(await stored(page, "conversationStarts")).toBeNull();
  });

test("cancelled voice install stays quiet after closing setup and a late callback", async ({
  page,
}) => {
  await prepare(page);
  await press(page, "Cancel download");
  await expect(page.getByRole("button", { name: "Download voice" })).toBeEnabled();
  await press(page, "Finish setup");
  await page.evaluate(() => window.dispatchEvent(new Event("install-local-voice")));
  await expect(page.locator(".notice")).toHaveCount(0);
  expect(await stored(page, "localVoice")).toBeNull();
});

test("a failed installation allows removal of files already saved", async ({ page }) => {
  await prepare(page);
  await page.evaluate(() => {
    sessionStorage.setItem("localVoice", "damaged");
    sessionStorage.setItem("failLocalVoice", "yes");
    window.dispatchEvent(new Event("install-local-voice"));
  });
  await expect(page.getByText("Download unavailable.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove local voice" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Test voice" })).toHaveCount(0);
  expect(await stored(page, "download_local_voice")).toBe("1");
});

test("damaged files can be removed offline without downloading a replacement", async ({ page }) => {
  await selectLocal(page, "damaged");
  await expect(page.getByRole("button", { name: "Download voice" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Test voice" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Remove local voice" })).toBeVisible();
  await press(page, "Remove local voice");
  await press(page, "Keep voice");
  expect(await stored(page, "remove_local_voice")).toBeNull();
  await press(page, "Remove local voice");
  await press(page, "Remove download");
  await expect(page.getByRole("button", { name: "Remove local voice" })).toHaveCount(0);
  expect(await stored(page, "localVoice")).toBe("missing");
  expect(await stored(page, "download_local_voice")).toBeNull();
});

test("a partial removal leaves repair available and keeps the error visible", async ({ page }) => {
  await selectLocal(page, "installed");
  await page.evaluate(() => sessionStorage.setItem("failVoiceRemoval", "yes"));
  await press(page, "Remove local voice");
  await press(page, "Remove download");
  await expect(page.getByText("Couldn’t remove all local voice files.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Download voice" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Test voice" })).toHaveCount(0);
  await press(page, "Download voice");
  await expect(page.getByRole("button", { name: "Test voice" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a failed sample rechecks local files when the error is dismissed", async ({ page }) => {
  await selectLocal(page, "installed");
  await press(page, "Test voice");
  await page.evaluate(() => sessionStorage.setItem("localVoice", "damaged"));
  await press(page, "Play sample");
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Install");
  await press(page, "Cancel");
  await expect(page.getByRole("button", { name: "Download voice" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Test voice" })).toHaveCount(0);
  expect(await stored(page, "download_local_voice")).toBeNull();
});

test("a failed local opening returns to setup with the missing files detected", async ({
  page,
}) => {
  await selectLocal(page, "installed");
  await press(page, "Finish setup");
  await press(page, "Practice call");
  await expect(page.getByRole("button", { name: "Start conversation" })).toBeVisible();
  await page.evaluate(() => sessionStorage.removeItem("localVoice"));
  await press(page, "Start conversation");
  await expect(page.getByRole("alert")).toContainText("Install");
  await press(page, "Set up a new conversation");
  await expect(page.getByRole("button", { name: "Download voice" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start conversation" })).toHaveCount(0);
  expect(await stored(page, "download_local_voice")).toBeNull();
});
