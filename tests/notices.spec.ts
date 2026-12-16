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
