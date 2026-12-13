import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { stored } from "./features";

async function prepare(page: Page) {
  await page.setViewportSize({ width: 760, height: 580 });
  await page.emulateMedia({ colorScheme: "dark", contrast: "more" });
  await openDesktop(page, { firstRun: true });
  await page.locator("html").evaluate((root) => {
    root.classList.add("large");
    root.setAttribute("dir", "rtl");
  });
  await page
    .getByRole("combobox", { name: "Conversation partner", exact: true })
    .selectOption("local");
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
