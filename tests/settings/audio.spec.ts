import { expect, test } from "@playwright/test";
import { openDesktop, press } from "../support/desktop";

test("an input reconnected while Settings is open becomes selectable", async ({ page }) => {
  await openDesktop(page);
  await press(page, "Settings");
  const mic = page.getByRole("combobox", { name: "Default microphone", exact: true });
  await mic.selectOption("usb");
  for (const connected of ["no", "yes"]) {
    await page.evaluate((value) => {
      sessionStorage.setItem("connected", value);
      window.dispatchEvent(new Event("focus"));
    }, connected);
    await expect(mic.locator("option:checked")).toHaveText(
      connected === "no" ? "Disconnected input" : "USB microphone",
    );
  }
});
