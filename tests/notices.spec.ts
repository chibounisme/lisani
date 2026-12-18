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
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText("Couldn’t save your preferences");
  await page.evaluate(() => sessionStorage.setItem("writable", "yes"));
  await press(page, "Retry save");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await press(page, "Settings");
  await expect(summary).not.toBeChecked();
});

test("clearing history shows the result on Progress", async ({ page }) => {
  await openDesktop(page, { damagedEntry: true });
  await press(page, "Progress");
  await press(page, "Clear history");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Clear your entire history?" })).toBeVisible();
  await press(page, "Delete all practices");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("History cleared.");
  await press(page, "Dismiss notification");
  await expect(page.getByText("History cleared.")).toHaveCount(0);
});
