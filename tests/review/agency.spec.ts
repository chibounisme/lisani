import { expect, test } from "@playwright/test";
import { appointments } from "../fixtures/appointment";
import { press } from "../support/desktop";
import { list, requests } from "../support/sessions";

for (const language of ["en", "ar"] as const) {
  const ar = language === "ar";
  test(`a successful answer can feel difficult without becoming a correction in ${language}`, async ({
    page,
  }) => {
    await appointments(page, language, 2);
    await press(page, ar ? "السجل" : "History");
    await page.locator(".library-open").last().click();
    const advice = page.locator(".guide-practice");
    const before = await advice.innerText();
    const success = page.locator('[data-turn="turn-5"] .annotation');
    await success.click();
    const panel = page.locator(".experience");
    await expect(panel.locator("summary")).toHaveText(ar ? "كيف كان شعورك؟" : "How did that feel?");
    await expect(page.locator(".effort")).toBeHidden();
    await panel.locator("summary").click();
    await press(page, ar ? "نعم" : "Yes");
    await expect
      .poll(async () => (await list(page)).find((c) => c.id === "appointment-1")?.difficult?.kind)
      .toBe("success");
    expect((await list(page)).find((c) => c.id === "appointment-1")?.goal).toBe("yes");
    await page.keyboard.press("Escape");
    await expect(advice).toHaveText(before, { useInnerText: true });
    await expect(success).toBeFocused();
    await press(page, ar ? "الإحصاءات" : "Stats");
    await press(page, ar ? "تجربتي" : "My experience");
    await page.locator(".saved-moments summary").click();
    const moment = page.locator('[data-entry="difficult-appointment-1"]');
    await expect(moment).toContainText(ar ? "ما نجح" : "What worked");
    await moment.click();
    await expect(page.locator(".effort [aria-pressed=true]")).toBeVisible();
    await expect(page.locator(".moment-source .quotation")).toContainText(
      ar ? "الخميس" : "Thursday",
    );
    expect(await requests(page)).toHaveLength(0);
  });

  test(`a second note keeps its meaning and success tone in ${language}`, async ({ page }) => {
    await appointments(page, language, 1, (call) => {
      const first = call.turns[1];
      if (!first || !call.review) throw new Error("Missing reply");
      call.review.findings.push({
        turnId: first.id,
        quote: ar ? "عندي موعد" : "I have an appointment",
        startMs: first.startMs,
        endMs: first.endMs,
        kind: "success",
        explanation: ar ? "حدّدت موضوع المكالمة." : "You named the topic.",
        evidenceId: "",
        suggestion: "",
      });
    });
    await press(page, ar ? "السجل" : "History");
    await page.locator(".library-open").click();
    const extra = page.locator('[data-turn="turn-1"] .more-notes');
    await expect(extra).toHaveText(ar ? "ما نجح" : "What worked");
    const color = await page
      .locator('[data-tone="good"] .note-title')
      .first()
      .evaluate((el) => getComputedStyle(el).color);
    await expect(extra).toHaveCSS("color", color);
  });
  test(`dismissal returns focus to the affected turn and keeps ordinary pauses out of the margin in ${language}`, async ({
    page,
  }) => {
    await appointments(page, language);
    await press(page, ar ? "السجل" : "History");
    await page.locator(".library-open").first().click();
    const row = page.locator('[data-turn="turn-1"]');
    await row.locator(".annotation").click();
    await press(page, ar ? "تجاهل" : "Dismiss");
    await page.keyboard.press("Escape");
    await expect(row.locator(".spoken")).toBeFocused();
    await expect(
      page.locator(".marginalia").getByText(ar ? "وقفة" : "Pause", { exact: true }),
    ).toHaveCount(0);
    await row.locator(".spoken").click();
    await page.locator(".delivery-evidence summary").click();
    await expect(page.locator(".delivery-evidence button").first()).toBeVisible();
  });
}
