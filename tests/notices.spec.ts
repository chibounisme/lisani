import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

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
  const summary = page.getByRole("switch", { name: "Offer to save a summary" });
  await summary.uncheck();
  await press(page, "Dark");
  await press(page, "Today");
  const notice = page.getByRole("group", { name: "Notification" });
  await expect(notice.getByRole("alert")).toContainText("Couldn’t save your preferences");
  await press(page, "Retry save");
  await expect(notice.getByRole("button", { name: "Retry save" })).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("writable", "yes"));
  await press(page, "Retry save");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await press(page, "Settings");
  await expect(summary).not.toBeChecked();
});

test("a failed start leaves the page header in place and can be dismissed", async ({ page }) => {
  await openDesktop(page);
  await page.getByRole("textbox").fill("Ask for a deadline extension.");
  const header = page.getByRole("heading", { name: "What do you want to say?" });
  const before = await header.boundingBox();
  await page.evaluate(() => sessionStorage.setItem("refuseBegin", "yes"));
  await press(page, "Review scene");
  const notice = page.getByRole("group", { name: "Notification" });
  await expect(notice.getByRole("alert")).toHaveText("Audio is busy.");
  expect(await header.boundingBox()).toEqual(before);
  await press(page, "Dismiss notification");
  await expect(notice).toHaveCount(0);
});
