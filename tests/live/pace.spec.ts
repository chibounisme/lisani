import { expect, test } from "@playwright/test";
import { paceSample } from "../fixtures/paceSample";
import { finishOpening, hangUp, ready } from "../support/conversation";
import { press } from "../support/desktop";
import { latest } from "../support/sessions";

for (const language of ["en", "ar"] as const) {
  const ar = language === "ar";
  test(`one sustained change gives a quiet hint and a replayable moment in ${language}`, async ({
    page,
  }) => {
    await ready(page, {}, {}, { appLanguage: language });
    await press(page, ar ? "ابدأ" : "Start");
    await finishOpening(page);
    await expect(page.getByRole("meter")).toBeVisible();
    const hint = page.getByText(ar ? "ربما زادت سرعة كلامك." : "Your pace may have picked up.");
    await page.clock.runFor(1100);
    for (const { startMs, endMs, text } of paceSample(ar)) {
      await page.clock.runFor(1000);
      await expect(hint).toHaveCount(0);
      await page.evaluate(
        (detail) => window.dispatchEvent(new CustomEvent("live-delta", { detail })),
        {
          type: "session.input_transcript.delta",
          event_id: String(startMs),
          delta: text,
          start_ms: startMs + 1000,
          end_ms: endMs + 1000,
        },
      );
    }
    await page.clock.runFor(150);
    await expect(hint).toBeVisible();
    const dismiss = page.getByRole("button", {
      name: ar ? "إخفاء هذا التلميح" : "Dismiss this tip",
    });
    const mute = page.getByRole("button", { name: ar ? "كتم الصوت" : "Mute", exact: true });
    await mute.focus();
    await dismiss.press("Enter");
    await expect(mute).toBeFocused();
    await page.clock.runFor(500);
    await expect(hint).toHaveCount(0);
    await press(page, ar ? "خيارات المكالمة" : "Call options");
    await expect(
      page.getByRole("switch", { name: ar ? "تلميحات أثناء المكالمة" : "Live tips" }),
    ).toBeChecked();
    await hangUp(page, language);
    await expect
      .poll(async () => (await latest(page)).moments.find((m) => m.kind === "pace"))
      .toMatchObject({
        startMs: 11_000,
        endMs: 21_000,
      });
    await expect(page.locator(".conversation-timeline")).toContainText(
      ar ? "مقطع أسرع" : "A faster stretch",
    );
  });
}
