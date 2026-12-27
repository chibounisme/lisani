import { expect, test } from "@playwright/test";
import { appointments } from "../fixtures/appointment";
import { checkSizes } from "../support/arabicLayout";
import { press } from "../support/desktop";
import { set } from "../support/sessions";

test("a missing review links back to the Stats example that opened it", async ({ page }) => {
  await appointments(page, "en", 6);
  await press(page, "Stats");
  await page.locator(".recent summary").click();
  const example = page.locator(".compare-periods section button").first();
  await set(page, "archiveFailure", "archive_open");
  await example.click();
  await expect(page.getByRole("alert")).toHaveText("Couldn’t open this conversation.");
  await press(page, "Back to stats");
  await expect(example).toBeFocused();
});

for (const language of ["en", "ar"] as const) {
  const ar = language === "ar";
  test(`the timeline links strengths, sound and a listener’s clarification in ${language}`, async ({
    page,
  }) => {
    await appointments(page, language);
    await press(page, ar ? "السجل" : "History");
    await page.locator(".library-open").first().click();
    const timeline = page.locator(".conversation-timeline");
    await expect(timeline.locator(".exchange")).toHaveCount(7);
    await expect(timeline.locator(".annotation")).toHaveCount(3);
    await expect(timeline.getByRole("heading")).toHaveCount(0);
    await expect(timeline).toHaveCSS("direction", ar ? "rtl" : "ltr");
    await checkSizes(page);
    const note = timeline.locator('[data-turn="turn-3"] .annotation');
    await note.click();
    const moment = page.locator(".moment");
    await expect(moment.locator(".moment-source .quote-source")).toContainText(
      ar ? "الخميس وإلا الجمعة" : "Thursday or Friday",
    );
    await expect(moment.locator(".moment-notes h2")).toContainText(
      ar ? "آخر الجمعة" : "the end of the week",
    );
    const reply = ar ? "تقصد الخميس وإلا الجمعة؟" : "Which day do you mean, Thursday or Friday?";
    await expect(moment.getByText(reply, { exact: true })).toHaveCount(1);
    await expect(moment.locator(".moment-notes")).not.toContainText(reply);
    await checkSizes(page);
    await expect(moment.locator(".reply-example")).toContainText(
      ar ? "الخميس مع العشرة" : "Thursday at ten",
    );
    await moment.locator(".moment-source .quote-source").click();
    await expect(moment.locator(".moment-source .quotation")).toContainText(
      ar ? "الخميس وإلا الجمعة" : "Thursday or Friday",
    );
    await expect(moment.locator(".try-line")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(note).toBeFocused();
    await timeline.locator('[data-turn="turn-5"] .annotation').click();
    await expect(moment.locator(".moment-source .quote-source")).toContainText(
      ar ? "بدّلتلك الموعد" : "moved it to Thursday",
    );
    await expect(moment.getByRole("group", { name: /Did this feel|هل كان الكلام/ })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await timeline.locator('[data-turn="turn-1"] .annotation').click();
    await expect(moment.locator(".time")).toHaveText("0:03.42 – 0:04.1");
    await expect(moment.locator(".effort")).toBeHidden();
    await moment.locator(".experience summary").click();
    await expect(moment.locator(".effort")).toBeVisible();
  });
}

for (const language of ["en", "ar"] as const) {
  const arabic = language === "ar";
  test(
    "examples stay private in History and link to comparable calls and personal bookmarks in " +
      language,
    async ({ page }) => {
      await appointments(page, language, 6);
      await press(page, arabic ? "السجل" : "History");
      const first = page.locator(".library-open").first();
      const phrase = arabic ? "الخميس مع العشرة" : "Thursday at ten";
      await expect(first).not.toContainText(phrase);
      await press(page, arabic ? "عرض مقتطفات" : "Show excerpts");
      await expect(first).toContainText(phrase);
      await expect(first.locator("strong bdi")).toHaveAttribute("lang", arabic ? "ar-TN" : "en");
      await first.click();
      const success = page.locator('[data-turn="turn-5"]');
      await expect(success.locator("mark")).toContainText(arabic ? "الخميس" : "Thursday");
      await success.locator(".spoken").click();
      await expect(page.locator(".moment-notes h2")).toContainText(arabic ? "الخميس" : "Thursday");
      await press(page, arabic ? "الاحتفاظ بهذه اللحظة" : "Keep this moment");
      await press(page, arabic ? "المحادثة" : "Conversation");
      await press(page, arabic ? "العودة إلى السجل" : "Back to history");
      await expect(first).toContainText(phrase);
      await press(page, arabic ? "عرض الإحصاءات" : "View stats");
      await expect(page.locator(".example-quote").last()).toContainText(
        arabic ? "الخميس" : "Thursday",
      );
      await expect(page.locator(".example-quote").first()).toContainText(
        arabic ? "يمكن نهار الجمعة" : "Maybe Friday",
      );
      await page.locator(".recent summary").click();
      const earlier = page.locator(".compare-periods section").first();
      await expect(earlier.locator("button")).toHaveCount(3);
      const example = earlier.locator("button").first();
      await example.click();
      await expect(page.locator(".moment-source .quotation")).toContainText(
        arabic ? "الخميس" : "Thursday",
      );
      await press(page, arabic ? "المحادثة" : "Conversation");
      await press(page, arabic ? "العودة إلى الإحصاءات" : "Back to stats");
      await expect(example).toBeFocused();
      await press(page, arabic ? "تجربتي" : "My experience");
      await page.locator(".saved-moments summary").click();
      const saved = page.locator(".saved-moments button");
      await expect(saved).toHaveCount(1);
      await saved.click();
      await expect(page.locator(".moment-notes h2")).toContainText(arabic ? "الخميس" : "Thursday");
      await checkSizes(page);
    },
  );
}

for (const language of ["en", "ar"] as const) {
  const ar = language === "ar";
  test(`search respects the original language and restores the matching line ${language}`, async ({
    page,
  }) => {
    await appointments(page, language);
    await press(page, ar ? "السجل" : "History");
    await page.locator(".library-open").first().click();
    await page.keyboard.press("Meta+f");
    const dialog = page.getByRole("dialog");
    const field = dialog.getByRole("searchbox");
    await expect(field).toBeFocused();
    await field.fill(ar ? "نبدلو" : "appointment on tuesday");
    const row = dialog.locator(".find-moment li button");
    await expect(row).toHaveCount(1);
    await row.click();
    await expect(page.locator(".moment-source .quotation")).toContainText(ar ? "نبدّلو" : "Tuesday");
    await page.keyboard.press("Escape");
    await expect(page.locator('[data-turn="turn-1"] .spoken')).toBeFocused();
    const search = page.getByRole("button", { name: ar ? "البحث عن لحظة" : "Find a moment" });
    await search.click();
    const filter = dialog.getByRole("combobox");
    await filter.selectOption("speech");
    await expect(row).toHaveCount(4);
    await filter.selectOption("meaning");
    await expect(row).toHaveCount(2);
    await row.last().click();
    await press(page, ar ? "تجاهل" : "Dismiss");
    await expect(page.locator(".moment-notes")).toContainText(ar ? "تم التجاهل" : "Dismissed");
    await search.click();
    await filter.selectOption("hidden");
    await expect(row).toHaveCount(1);
    await row.click();
    await press(page, ar ? "تراجع" : "Undo");
    await page.keyboard.press("Escape");
    await expect(page.locator('[data-turn="turn-5"] .spoken')).toBeFocused();
    await expect(page.locator('[data-turn="turn-5"] .annotation')).toBeVisible();
  });
}

test("seeking a paused call follows the words while row clicks play the complete line", async ({
  page,
}) => {
  await appointments(page);
  await press(page, "History");
  await page.locator(".library-open").first().click();
  const seek = page.getByRole("slider");
  await seek.press("Shift+ArrowRight");
  await expect(page.locator("[data-playing=true] .utterance")).toContainText("appointment");
  await expect(page.getByRole("button", { name: "Play conversation", exact: true })).toBeVisible();
  await seek.press("Shift+ArrowRight");
  await seek.press("Shift+ArrowRight");
  await expect(page.locator("[data-playing=true] .utterance")).toContainText("end of the week");
  await page.locator('[data-turn="turn-3"] .spoken').click();
  await expect(page.locator(".wave-play .time")).toContainText("0:12.7");
  await expect.poll(async () => Number(await seek.inputValue())).toBeLessThan(11900);
  await page.locator(".reply-example").click();
  await expect(page.locator(".moment-source .quotation")).toContainText("Thursday at ten");
  await press(page, "Dismiss");
  await press(page, "Conversation");
  await page.locator('[data-turn="turn-3"] .annotation').click();
  await expect(page.locator(".reply-example")).toHaveCount(0);
});
