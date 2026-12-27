import { expect, test } from "@playwright/test";
import { replay } from "../../src/replay/messages";
import { appointments } from "../fixtures/appointment";
import { longAppointment } from "../fixtures/longAppointment";
import { press } from "../support/desktop";

for (const lang of ["en", "ar"] as const) {
  test(`a timestamp plays the complete line without replacing the transcript in ${lang}`, async ({
    page,
  }) => {
    await appointments(page, lang);
    await press(page, lang === "en" ? "History" : "السجل");
    await page.locator(".library-open").click();
    const row = page.locator('[data-turn="turn-1"]');
    const listen = row.getByRole("button", { name: replay[lang].playLine("0:03") });
    await expect(listen).toBeVisible();
    await listen.click();
    const seek = page.getByRole("slider");
    await expect(page.getByRole("button", { name: replay[lang].pause, exact: true })).toBeVisible();
    await expect(page.locator(".moment")).toHaveCount(0);
    expect(Number(await seek.inputValue())).toBeLessThanOrEqual(3400);
    await page.clock.runFor(6500);
    await expect.poll(async () => Number(await seek.inputValue())).toBeGreaterThanOrEqual(7650);
    await expect(page.getByRole("button", { name: replay[lang].play, exact: true })).toBeVisible();
    await expect(listen).toBeFocused();
    await row.locator(".spoken").click();
    await expect(page.locator(".moment")).toBeVisible();
  });
}

test("reading ahead suspends following until the current line is requested", async ({ page }) => {
  await appointments(page, "en", 1, longAppointment);
  await press(page, "History");
  await page.locator(".library-open").click();
  await press(page, "Play conversation");
  await page.clock.runFor(1100);
  const area = page.locator(".replay-scroll");
  await area.evaluate((el) => {
    el.dispatchEvent(new WheelEvent("wheel", { bubbles: true, deltaY: 3200 }));
    el.scrollTop = el.scrollHeight;
  });
  const top = await area.evaluate((el) => el.scrollTop);
  expect(top).toBeGreaterThan(500);
  const follow = page.getByRole("button", { name: replay.en.returnToPlayback });
  await expect(follow).toBeVisible();
  await page.clock.runFor(5600);
  expect(await area.evaluate((el) => el.scrollTop)).toBe(top);
  await follow.click();
  await expect(page.locator(".exchange[data-playing=true]").first()).toBeInViewport();
  await expect(follow).toHaveCount(0);
});
