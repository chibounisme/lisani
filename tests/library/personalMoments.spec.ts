import { expect, test } from "@playwright/test";
import { appointments } from "../fixtures/appointment";
import { press } from "../support/desktop";

for (const language of ["en", "ar"] as const) {
  const ar = language === "ar";
  test(`a difficult start and a goal link to the right evidence at the same instant in ${language}`, async ({
    page,
  }) => {
    await appointments(page, language, 2, (call) => {
      if (!call.review || call.id !== "appointment-1") return;
      const original = call.review.findings[0];
      if (!original) throw new Error("Missing observed speech");
      call.review.findings.push({
        ...original,
        turnId: "turn-5",
        kind: "start",
        startMs: 20300,
        endMs: 21000,
        quote: ar ? "الخميس" : "Thursday",
      });
      call.decisions["turn-5-start-20300-21000"] = { difficulty: "yes" };
    });
    await press(page, ar ? "الإحصاءات" : "Stats");
    await expect(page.locator(".saved-moments")).toHaveCount(0);
    await page.locator('[data-entry="call-appointment-1"]').click();
    await expect(page.locator(".moment-notes h2")).toHaveText(ar ? "هدفك" : "Your goal");
    await expect(page.locator(".moment-notes")).toContainText(
      ar ? "حدّدت اليوم والساعة" : "You gave a day and time",
    );
    await press(page, ar ? "المحادثة" : "Conversation");
    await press(page, ar ? "العودة إلى الإحصاءات" : "Back to stats");
    await press(page, ar ? "تجربتي" : "My experience");
    await page.locator(".saved-moments summary").click();
    const link = page.locator('[data-entry="difficult-appointment-1"]');
    await expect(link).toContainText(ar ? "بداية متقطّعة محتملة" : "Possible interrupted start");
    await expect(link).toContainText(ar ? "تحقّق الهدف" : "Goal met");
    await link.click();
    await expect(page.locator(".moment-notes .effort [aria-pressed=true]")).toHaveText(
      ar ? "نعم" : "Yes",
    );
    await press(page, ar ? "تجاهل" : "Dismiss");
    await press(page, ar ? "المحادثة" : "Conversation");
    await press(page, ar ? "العودة إلى الإحصاءات" : "Back to stats");
    await expect(page.locator(".saved-moments")).toHaveCount(0);
  });
}
