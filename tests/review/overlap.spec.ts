import { expect, test } from "@playwright/test";
import { appointments } from "../fixtures/appointment";
import { checkSizes } from "../support/arabicLayout";
import { press } from "../support/desktop";

for (const language of ["en", "ar"] as const) {
  const ar = language === "ar";
  test(`ambiguous microphone speech stays replayable without attributing it to the caller in ${language}`, async ({
    page,
  }) => {
    await appointments(page, language, 1, (call) => {
      call.partnerSpeech = [
        [0, 2300],
        [8300, 10100],
      ];
      call.playbackMatches = [[8510, 9500]];
      call.turns.splice(1, 0, {
        id: "missing-300",
        speaker: "you",
        text: "",
        startMs: 300,
        endMs: 1900,
      });
      if (call.review) call.review.state = "partial";
    });
    await press(page, ar ? "السجل" : "History");
    await page.locator(".library-open").first().click();
    const label = ar ? "تداخل محتمل للصوتين" : "Possible overlap";
    const row = page.locator('[data-turn="missing-300"] .spoken');
    await expect(row.locator(".speaker")).toHaveText(label);
    await expect(row).toContainText(ar ? "النص غير متاح" : "No caption");
    await checkSizes(page);
    await row.click();
    await expect(page.locator(".moment-source h2")).toHaveText(label);
    await expect(page.locator(".delivery-evidence, .try-line")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: ar ? "تصحيح النص" : "Correct transcript" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await press(page, ar ? "البحث عن لحظة" : "Find a moment");
    await expect(page.locator(".find-moment li").nth(1)).toContainText(label);
    await page.keyboard.press("Escape");
    await press(page, ar ? "تفاصيل المكالمة" : "Call details");
    const segment = page
      .locator(".evidence-ranges")
      .filter({ hasText: ar ? "يطابق صوت المحاور" : "matching the partner’s voice" });
    await expect(segment).toBeVisible();
    await segment.getByRole("button").click();
    await expect(page.locator(".moment-source .quotation")).toContainText(
      ar ? "وقتاش" : "When would suit",
    );
  });
}
