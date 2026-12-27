import { expect, test } from "@playwright/test";
import { appointments } from "../fixtures/appointment";
import { checkSizes } from "../support/arabicLayout";
import { press } from "../support/desktop";
import { latest, list, reopen, requests } from "../support/sessions";

test("keeping a more precise overlap on a saved call preserves its link after reload", async ({
  page,
}) => {
  await appointments(page, "en", 1, (call) => {
    const partner = call.turns[0];
    const answer = call.measured.find((m) => m.turnId === "turn-1");
    if (!partner || !answer) throw new Error("Missing opening exchange");
    const { delivery } = answer;
    call.speechMs += delivery.spanMs - delivery.speechMs;
    delivery.speechMs = delivery.spanMs;
    delivery.gaps = [];
    partner.endMs = 4200;
    call.partnerSpeech = [[0, 4200]];
    const old = { kind: "overlap" as const, startMs: 3250, endMs: 4200 };
    call.measures.push(old);
    call.moments.push({ ...old, id: "overlap-3250-4200", turnId: "turn-1" });
  });
  await press(page, "History");
  await page.locator(".library-open").first().click();
  const marker = page.locator('[data-turn="turn-1"] .more-notes');
  await expect(marker).toContainText("Possible overlap");
  await marker.click();
  await expect(page.locator(".wave-play .time")).toHaveText("0:03.4 – 0:04.2");
  await press(page, "Keep this moment");
  await expect.poll(async () => (await list(page))[0]?.kept?.atMs).toBe(3400);
  await reopen(page);
  await marker.click();
  await expect(page.locator(".moment-notes")).toContainText("Kept");
  await expect(page.locator(".wave-play .time")).toHaveText("0:03.4 – 0:04.2");
});

for (const language of ["en", "ar"] as const) {
  const ar = language === "ar";
  const audio = ar ? "صوت بلا نص" : "Uncaptioned audio";
  const missing = ar ? "النص غير متاح" : "No caption";
  const label = ar ? "تداخل محتمل للصوتين" : "Possible overlap";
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
    const row = page.locator('[data-turn="missing-300"] .spoken');
    await expect(row.locator(".speaker")).toHaveText(audio);
    await expect(row).not.toContainText(missing);
    await checkSizes(page);
    await row.click();
    await expect(page.locator(".moment-source h2")).toHaveText(audio);
    await expect(page.locator(".delivery-evidence, .try-line")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: ar ? "تصحيح النص" : "Correct transcript" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await press(page, ar ? "البحث عن لحظة" : "Find a moment");
    await expect(page.locator(".find-moment li").nth(1)).toContainText(audio);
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

  test(`a saved run of ambiguous microphone fragments stays compact and editable in ${language}`, async ({
    page,
  }) => {
    await appointments(page, language, 1, (call) => {
      call.partnerSpeech = [[0, 2300]];
      const turns = [100, 540, 980, 1420, 1860, 2640].map((startMs) => ({
        id: `missing-${startMs}`,
        speaker: "you" as const,
        text: "",
        startMs,
        endMs: startMs + 310,
      }));
      call.turns.splice(1, 0, ...turns);
      for (const { id, startMs, endMs } of turns.slice(0, 5)) {
        call.measures.push({ kind: "speech", startMs, endMs });
        call.moments.push({
          kind: "overlap",
          id: `overlap-${startMs}-${endMs}`,
          turnId: id,
          startMs,
          endMs,
        });
      }
      call.moments.push({ id: "extra", kind: "overlap", startMs: 2180, endMs: 2350 });
      if (call.review) call.review.state = "partial";
    });
    const saved = await latest(page);
    await press(page, ar ? "السجل" : "History");
    await page.locator(".library-open").first().click();
    const timeline = page.locator(".conversation-timeline");
    const group = timeline.locator(".audio-clips");
    const summary = group.locator("summary");
    await expect(timeline.locator(".exchange")).toHaveCount(9);
    await expect(timeline).not.toContainText(label);
    await expect(summary).toContainText(audio);
    await expect(timeline.getByText(missing, { exact: true })).toHaveCount(1);
    await expect(timeline.locator('[data-turn="missing-2640"]')).toContainText(missing);
    const clip = group.locator('[data-turn="missing-980"] button');
    await expect(clip).toBeHidden();
    await page.getByRole("slider").press("ArrowRight");
    await expect(timeline.locator('[data-turn="turn-0"]')).toHaveAttribute("data-playing", "true");
    await expect(clip).toBeHidden();
    await summary.click();
    await expect(group.locator("[data-turn] button")).toHaveCount(5);
    await checkSizes(page);
    await clip.click();
    await expect(page.locator(".moment-source h2")).toHaveText(audio);
    await expect(page.locator(".delivery-evidence, .try-line")).toHaveCount(0);
    await expect(page.locator(".wave-play")).toContainText(
      ar ? "الاستماع إلى مسار الميكروفون" : "Listen to the microphone track",
    );
    await expect(page.locator(".wave-play .time")).toHaveText("0:00.98 – 0:01.29");
    await page.keyboard.press("Escape");
    await expect(clip).toBeFocused();
    await summary.click();
    await press(page, ar ? "البحث عن لحظة" : "Find a moment");
    await page.getByRole("searchbox").fill(audio);
    const results = page.locator(".find-moment li button");
    await expect(results).toHaveCount(5);
    await results.nth(2).click();
    await page.keyboard.press("Escape");
    await expect(clip).toBeFocused();
    await summary.click();
    await press(page, ar ? "تفاصيل المكالمة" : "Call details");
    const ranges = page
      .locator(".evidence-ranges")
      .filter({ hasText: ar ? "نص مفقود" : "Missing transcript" });
    await ranges.getByRole("button").nth(2).click();
    await expect(page.locator(".wave-play .time")).toHaveText("0:00.98 – 0:01.29");
    await page.keyboard.press("Escape");
    await expect(clip).toBeFocused();
    expect((await latest(page)).turns).toEqual(saved.turns);
    expect((await latest(page)).moments).toEqual(saved.moments);
    await clip.click();
    await press(page, ar ? "تصحيح النص" : "Correct transcript");
    const words = ar ? "لحظة، من فضلك" : "One moment, please.";
    await page.getByRole("textbox").fill(words);
    await press(page, ar ? "حفظ التغييرات" : "Save changes");
    await expect(page.locator(".moment-source .quotation")).toHaveText(words);
    await page.keyboard.press("Escape");
    await expect(timeline.locator('[data-turn="missing-980"] .spoken')).toBeFocused();
    await expect(timeline.locator(".audio-clips")).toHaveCount(2);
    await expect(timeline).toContainText(words);
    await timeline.locator('[data-turn="missing-980"] .spoken').click();
    await press(page, ar ? "تصحيح النص" : "Correct transcript");
    await press(page, ar ? "استعادة النص الأصلي" : "Restore original text");
    await press(page, ar ? "حفظ التغييرات" : "Save changes");
    await expect(page.locator(".moment-source h2")).toHaveText(audio);
    await page.keyboard.press("Escape");
    await expect(clip).toBeFocused();
    await expect(group).toHaveCount(1);
    expect(await requests(page)).toEqual([]);
  });
}
