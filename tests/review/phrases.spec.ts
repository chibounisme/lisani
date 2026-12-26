import { expect, test } from "@playwright/test";
import { appointments } from "../fixtures/appointment";
import { press } from "../support/desktop";

for (const language of ["en", "ar"] as const) {
  const ar = language === "ar";
  test(`seeking across an overlap follows both spoken phrases in ${language}`, async ({ page }) => {
    await appointments(page, language, 1, (call) => {
      const caller = call.turns[5],
        partner = call.turns[6];
      if (!caller || !partner) throw new Error("Expected an exchange");
      caller.fragments = [
        { text: ar ? "الخمي" : "Thurs", startMs: 20300, endMs: 21200 },
        { text: ar ? "س" : "day", startMs: 21200, endMs: 21400 },
        { text: ar ? " مع العشرة" : " at ten", startMs: 22500, endMs: 23500 },
        { text: ar ? "، يعيشك." : ", please.", startMs: 23500, endMs: 24600 },
      ];
      partner.startMs = 22900;
      partner.fragments = [
        { text: ar ? "بدّلتلك" : "All right,", startMs: 22900, endMs: 23900 },
        {
          text: ar
            ? " الموعد للخميس مع العشرة. نستنّاو فيك."
            : " I’ve moved it to Thursday at ten. See you then.",
          startMs: 24100,
          endMs: 28800,
        },
      ];
      call.measures.push({ kind: "overlap", startMs: 22900, endMs: 24600 });
    });
    await press(page, ar ? "السجل" : "History");
    await page.locator(".library-open").first().click();
    const seek = page.getByRole("slider");
    for (let i = 0; i < 4; i++) await seek.press("Shift+ArrowRight");
    await seek.press("ArrowRight");
    const highlights = () =>
      page.evaluate(() =>
        Array.from(CSS.highlights.get("spoken") ?? [])
          .map((r) => r.toString())
          .sort(),
      );
    await expect.poll(highlights).toEqual([ar ? "الخميس" : "Thursday"]);
    await seek.press("ArrowRight");
    await expect.poll(highlights).toEqual([]);
    await seek.press("ArrowRight");
    await expect(page.locator('[data-playing="true"]')).toHaveCount(2);
    await expect
      .poll(highlights)
      .toEqual((ar ? ["مع العشرة،", "بدّلتلك"] : ["at ten,", "All right,"]).sort());
    await page.locator('[data-turn="turn-5"] .spoken').click();
    await expect.poll(highlights).toEqual([]);
    await page
      .getByRole("button", {
        name: ar ? "الاستماع إلى مسار الميكروفون" : "Listen to the microphone track",
      })
      .click();
    await expect(page.locator(".replay-bar [role=alert]")).toHaveCount(0);
  });
}
