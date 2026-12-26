import { expect, test } from "@playwright/test";
import { checkSizes, useArabic as selectArabic } from "../support/arabicLayout";
import { openDesktop, press } from "../support/desktop";
import { stored } from "../support/features";

for (const language of ["en", "ar"] as const) {
  test(`call and review prices stay behind a disclosure in ${language}`, async ({ page }) => {
    const ar = language === "ar";
    await openDesktop(page);
    if (ar) await selectArabic(page);
    else await press(page, "Settings");
    const example = page.locator(".cost-example");
    await expect(example.locator("dl")).toBeHidden();
    await example.getByText(ar ? "مقارنة التكلفة" : "Compare costs").click();
    await expect(example.locator("dd")).toHaveText([/0.50/, /0.70/, /0.176/, /0.001/]);
    await checkSizes(page);
    await press(page, ar ? "أسعار OpenAI" : "OpenAI pricing");
    expect(await stored(page, "providerPage")).toBe("openaiPricing");
    expect(await stored(page, "conversationStarts")).toBeNull();
  });
}
