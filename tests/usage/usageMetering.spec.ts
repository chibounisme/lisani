import { expect, test } from "@playwright/test";
import type { UsageRecord } from "../../src/usage/totals";
import { checkSizes, useArabic as selectArabic } from "../support/arabicLayout";
import { openDesktop, press } from "../support/desktop";

test("historic voice tests keep both Live seconds and token-priced requests in the breakdown", async ({
  page,
}) => {
  await openDesktop(page);
  const active: UsageRecord = {
    id: 1,
    sessionId: 1,
    createdMs: Date.now(),
    kind: "test",
    model: "gpt-live-1.2",
    durationMs: 0,
    activeMs: 7000,
    videoMs: 0,
    answers: 0,
    tokens: null,
    costUsd: 0.0125,
  };
  const previous: UsageRecord = {
    id: 2,
    sessionId: 2,
    createdMs: active.createdMs,
    kind: "test",
    model: "gpt-realtime-2.1-mini",
    durationMs: 0,
    tokens: { input: 20, output: 10, cached: 0, audioInput: 10, audioOutput: 5 },
    costUsd: 0.0001,
  };
  await page.evaluate(
    (data) => localStorage.setItem("usage", JSON.stringify(data)),
    [active, previous],
  );
  await press(page, "Usage");
  await press(page, "Activity by model");
  const table = page.getByRole("table", { name: "By activity" });
  await expect(table.getByRole("cell")).toHaveText(["1 / 1", "0:07 / 30", "$0.0126"]);
});

for (const arabic of [false, true]) {
  test(`usage distinguishes local and billable time in ${arabic ? "Arabic" : "English"}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 760, height: 580 });
    await openDesktop(page);
    if (arabic) await selectArabic(page);
    const first: UsageRecord = {
      id: 1,
      sessionId: 1,
      createdMs: Date.now(),
      model: "gpt-live-1.2",
      kind: "live",
      durationMs: 4000,
      activeMs: 8200,
      videoMs: 3500,
      answers: 0,
      metering: { voiceMs: 15000, standbyMs: 0, videoMs: 4000, reported: true },
      tokens: null,
      costUsd: 0.01383333,
    };
    const partial: UsageRecord = {
      ...first,
      id: 2,
      sessionId: 2,
      createdMs: first.createdMs - 120000,
      metering: { voiceMs: 15000, standbyMs: 0, videoMs: 3500, reported: false },
      costUsd: 0.01366667,
    };
    await page.evaluate(
      (rows) => localStorage.setItem("usage", JSON.stringify(rows)),
      [first, partial],
    );
    await press(page, arabic ? "الاستخدام" : "Usage");
    const sessions = page.getByRole("region", { name: arabic ? "حسب الجلسة" : "By session" });
    await sessions.getByRole("button").first().click();
    const reported = page.getByText(arabic ? /احتسبت OpenAI مدة/ : /OpenAI reported/);
    await expect(reported).toContainText(/0:15.+0:04/);
    await expect(page.locator(".usage-detail dd").nth(1)).toHaveText("0:08");
    await expect(page.locator(".usage-detail dd").nth(2)).toHaveText("0:03");
    await checkSizes(page);
    await page.keyboard.press("Escape");
    await press(page, arabic ? "عرض المزيد من الجلسات" : "Show more sessions");
    await sessions.getByRole("button").nth(1).click();
    await expect(reported).toHaveCount(0);
    await expect(
      page.getByText(arabic ? /لم تُرسل OpenAI/ : /didn’t send a final total/),
    ).toBeVisible();
    await checkSizes(page);
  });
}
