import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

for (const [name, os] of [
  ["macOS", "Macintosh"],
  ["Windows", "Windows NT 10.0"],
  ["Linux", "X11; Linux x86_64"],
] as const) {
  test(`${name} shows its own shortcut and records only on that key`, async ({ page }) => {
    await page.addInitScript((ua) => {
      Object.defineProperty(navigator, "userAgent", { value: `Mozilla/5.0 (${ua})` });
    }, os);
    await openDesktop(page);
    const mac = name === "macOS";
    expect(await page.locator("html").evaluate((el) => el.hasAttribute("data-mac"))).toBe(mac);
    await press(page, "Start practice");
    const record = page.getByRole("button", { name: "Start speaking" });
    await expect(record).toHaveAttribute("title", mac ? "⌘ Return" : "Ctrl Enter");
    await page.keyboard.press(mac ? "Control+Enter" : "Meta+Enter");
    await expect(record).toBeVisible();
    await page.keyboard.press(mac ? "Meta+Enter" : "Control+Enter");
    await expect(page.getByRole("button", { name: "Done speaking" })).toBeVisible();
  });
}
