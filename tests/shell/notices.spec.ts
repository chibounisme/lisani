import { expect, test } from "@playwright/test";
import { openDesktop, press } from "../support/desktop";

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
  const microphone = page.getByRole("combobox", { name: "Default microphone" });
  await microphone.selectOption("usb");
  await press(page, "Dark");
  await press(page, "Practice");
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
  await expect(microphone).toHaveValue("usb");
});

test("a failed start leaves the page header in place and can be dismissed", async ({ page }) => {
  await openDesktop(page);
  await page.getByRole("radio", { name: "Ask your manager for more time" }).check();
  const header = page.getByRole("heading", { name: "What would you like to practise?" });
  const before = await header.boundingBox();
  await page.evaluate(() => sessionStorage.setItem("refuseBegin", "yes"));
  await press(page, "Start");
  const notice = page.getByRole("group", { name: "Notification" });
  await expect(notice.getByRole("alert")).toHaveText("Finish your current recording first.");
  expect(await header.boundingBox()).toEqual(before);
  await press(page, "Dismiss notification");
  await expect(notice).toHaveCount(0);
});
