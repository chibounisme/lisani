import { expect, test } from "@playwright/test";
import { appointments } from "../fixtures/appointment";
import { longAppointment } from "../fixtures/longAppointment";
import { checkSizes } from "../support/arabicLayout";
import { press } from "../support/desktop";

for (const language of ["en", "ar"] as const) {
  const ar = language === "ar";
  test(`the opening of a long call links straight to the two examples in ${language}`, async ({
    page,
  }) => {
    await appointments(page, language, 1, longAppointment);
    await press(page, ar ? "السجل" : "History");
    await page.locator(".library-open").first().click();
    const focus = page.locator(".guide-moment");
    const spoken = ar ? "ar-TN" : "en";
    await expect(focus).toHaveCount(2);
    await expect(page.locator(".conversation-timeline").getByRole("complementary")).toHaveCount(0);
    const columns = await page.locator(".spoken").evaluateAll(
      (rows, rtl) =>
        rows.map((row) => {
          const clock = row.closest(".exchange")?.querySelector("time")?.getBoundingClientRect();
          const speaker = row.querySelector(".speaker")?.getBoundingClientRect();
          const line = row.querySelector(".utterance")?.getBoundingClientRect();
          if (!clock || !speaker || !line) throw new Error("Missing transcript labels");
          return { position: rtl ? clock.right : clock.left, separate: speaker.bottom <= line.top };
        }),
      ar,
    );
    expect(columns.every((c) => c.position === columns[0]?.position && c.separate)).toBe(true);
    await expect(focus.last().locator("time")).toHaveJSProperty(
      "clientHeight",
      await focus
        .first()
        .locator("time")
        .evaluate((time) => time.clientHeight),
    );
    await expect(focus.first().locator("bdi")).toHaveAttribute("lang", language);
    await expect(page.locator(".utterance").first()).toHaveAttribute("lang", spoken);
    await expect(focus.first()).toContainText(
      ar ? "وأكّد محاورك الموعد" : "The receptionist confirmed both.",
    );
    await expect(focus.last()).toContainText(ar ? "بداية جديدة محتملة" : "Possible restart");
    const example = focus.last().locator("bdi");
    await expect(example).toContainText(ar ? "عندي" : "I have");
    await expect(example).toHaveAttribute("lang", spoken);
    const practice = page.locator(".guide-practice");
    await expect(practice).toContainText(ar ? "الخميس مع العشرة" : "Thursday at ten");
    await expect(practice.locator("bdi")).toHaveAttribute("lang", spoken);
    await expect(practice).not.toContainText(ar ? "آخر الجمعة" : "the end of the week");
    await checkSizes(page);
    await focus.last().click();
    await expect(page.locator(".moment .delivery-evidence")).toHaveAttribute("open", "");
    await page.keyboard.press("Escape");
    await practice.click();
    await expect(page.locator(".moment-notes h2")).toContainText(
      ar ? "آخر الجمعة" : "the end of the week",
    );
    await expect(page.locator(".moment-notes h2")).toHaveAttribute("lang", spoken);
    await expect(page.locator(".moment-source .quotation")).toHaveAttribute("lang", spoken);
    await expect(page.locator(".reply-example")).toContainText(
      ar ? "في المرة القادمة، ابدأ بقول" : "Next time, start with",
    );
    await page.keyboard.press("Escape");
    await expect(practice).toBeFocused();
    await press(page, ar ? "البحث عن لحظة" : "Find a moment");
    await expect(page.locator(".find-moment li bdi").first()).toHaveAttribute("lang", spoken);
  });
}

test("a wording suggestion links to the original line", async ({ page }) => {
  await appointments(page, "en", 1, (call) => {
    const turn = call.turns[1];
    if (!turn || !call.review) throw new Error("Missing answer");
    turn.text = "I have a appointment on Tuesday.";
    call.review.findings = [
      {
        kind: "wording",
        turnId: turn.id,
        quote: "a appointment",
        suggestion: "an appointment",
        startMs: turn.startMs,
        endMs: turn.endMs,
        explanation: "Use an before a vowel sound.",
        evidenceId: "",
      },
    ];
    longAppointment(call);
  });
  await press(page, "History");
  await page.locator(".library-open").click();
  const jump = page.locator(".guide-practice");
  await expect(jump).toContainText("an appointment");
  await jump.click();
  await expect(page.locator(".moment-source .quotation")).toContainText("a appointment");
});

test("an outcome with a cited reply is visible even without individual findings", async ({
  page,
}) => {
  await appointments(page, "en", 1, (call) => {
    if (!call.review?.goal) throw new Error("Missing review");
    call.review.findings = [];
    call.review.language = "ar";
    call.review.goal.reason = "حدّدت اليوم والساعة وأكّد محاورك الموعد.";
  });
  await press(page, "History");
  await page.locator(".library-open").first().click();
  const jump = page.locator(".guide-moment").filter({ hasText: "Your goal" });
  await expect(jump).toHaveCount(1);
  await expect(jump).toContainText("Your goal");
  await expect(jump.locator("bdi")).toHaveAttribute("lang", "ar");
  await jump.click();
  await expect(page.locator(".moment .quotation")).toContainText("Thursday");
});
