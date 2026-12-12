import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

for (const name of ["macOS", "Windows and Linux"]) {
  test(`Recording shortcut on ${name} matches its label and ignores other modifiers`, async ({
    page,
  }) => {
    const mac = name === "macOS";
    await openDesktop(page, { mac });
    expect(await page.locator("html").evaluate((el) => el.hasAttribute("data-mac"))).toBe(mac);
    await press(page, "Start practice");
    const record = page.getByRole("button", { name: "Start speaking" });
    await expect(record).toHaveAttribute("title", mac ? "⌘ Return" : "Ctrl Enter");
    await expect(record).toHaveAttribute("aria-keyshortcuts", mac ? "Meta+Enter" : "Control+Enter");
    await page.keyboard.press(mac ? "Control+Enter" : "Meta+Enter");
    await page.keyboard.press("Control+Meta+Enter");
    await page.keyboard.press(mac ? "Meta+Shift+Enter" : "Control+Shift+Enter");
    expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBeNull();
    await expect(record).toBeVisible();
    await page.keyboard.press(mac ? "Meta+Enter" : "Control+Enter");
    await expect(page.getByRole("button", { name: "Done speaking" })).toBeVisible();
  });
}
