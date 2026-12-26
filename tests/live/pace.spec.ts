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
    const hint = page.getByText(ar ? "صرت تتكلّم بوتيرة أسرع." : "Your pace picked up.");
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
    await press(page, ar ? "إخفاء التلميحات" : "Hide live tips");
    await expect(hint).toHaveCount(0);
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
