import { expect, test } from "@playwright/test";
import type { UsageRecord } from "../../src/usage/totals";
import { checkSizes, useArabic as selectArabic } from "../support/arabicLayout";
import { openDesktop, press } from "../support/desktop";
import { stored } from "../support/features";

for (const language of ["en", "ar"] as const) {
  test(`usage shows session costs and discloses the pricing link in ${language}`, async ({
    page,
  }) => {
    const ar = language === "ar";
    const pricing = ar ? "أسعار OpenAI" : "OpenAI pricing";
    await openDesktop(page);
    if (ar) await selectArabic(page);
    else await press(page, "Settings");
    await expect(page.getByText(pricing, { exact: true })).toHaveCount(0);

    const now = Date.now();
    const rows: UsageRecord[] = [0.5, 0.7, 0.176, 0.001].map((costUsd, index) => ({
      id: index + 1,
      sessionId: index + 1,
      createdMs: now - index * 60_000,
      kind: "review",
      model: "gpt-6.3-astra",
      durationMs: 0,
      tokens: null,
      costUsd,
    }));
    await page.evaluate((data) => localStorage.setItem("usage", JSON.stringify(data)), rows);
    await press(page, ar ? "الاستخدام" : "Usage");
    await expect(page.locator(".usage-amount bdi")).toHaveText([
      /0\.50/,
      /0\.70/,
      /0\.176/,
      /0\.001/,
    ]);
    const link = page.getByRole("button", { name: pricing });
    await expect(link).toBeHidden();
    await page.getByText(ar ? "كيف تُقدَّر التكلفة؟" : "How costs are estimated").click();
    await expect(link).toBeVisible();
    await checkSizes(page);
    await link.click();
    expect(await stored(page, "providerPage")).toBe("openaiPricing");
    expect(await stored(page, "conversationStarts")).toBeNull();
  });
}
