import { expect, test } from "@playwright/test";
import { openDesktop, press } from "../support/desktop";
import { stored } from "../support/features";

for (const ar of [false, true]) {
  test(`a failed setup check retries in ${ar ? "Arabic" : "English"} before opening any personal data`, async ({
    page,
  }) => {
    if (ar)
      await page.addInitScript(() =>
        localStorage.setItem("lisani.preferences.v1", JSON.stringify({ appLanguage: "ar" })),
      );
    await openDesktop(page, { failedStartup: true, firstRun: !ar });
    await expect(page.locator("html")).toHaveAttribute("dir", ar ? "rtl" : "ltr");
    await expect(page.getByRole("heading")).toContainText(ar ? "تعذّر" : "couldn’t check");
    await expect.poll(() => stored(page, "nativeLanguage")).toBe(ar ? "ar" : "en");
    await expect(page.locator("aside, .today, input")).toHaveCount(0);
    await press(page, ar ? "حاول مجددًا" : "Try again");
    await expect(page.locator(ar ? ".today" : ".welcome .app-logo")).toBeVisible();
    for (const key of ["setupComplete", "micStarts", "conversationStarts"])
      expect(await stored(page, key)).toBeNull();
  });
}
