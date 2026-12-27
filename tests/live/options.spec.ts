import { expect, test } from "@playwright/test";
import { begin, finishOpening, hangUp, ready, reply } from "../support/conversation";
import { press } from "../support/desktop";
import { enlargeText, stored } from "../support/features";
import { requests, set, settle } from "../support/sessions";

for (const allowed of [false, true]) {
  test(`video review stays ${allowed ? "on" : "off"} through a camera restart and hang-up`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 760, height: 580 });
    await ready(page, {}, {}, { reviewVideo: !allowed });
    await enlargeText(page);
    await set(page, "cameraAccess");
    await set(page, "signal", "silent");
    await begin(page);
    const options = page.getByRole("button", { name: "Call options" });
    const video = page.getByRole("switch", { name: "Include video in Astra reviews" });
    const tips = page.getByRole("switch", { name: "Live tips" });
    const preview = page.locator(".camera-preview");
    await expect(options).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("switch")).toHaveCount(0);
    await press(page, "Turn on camera");
    await expect(preview).toBeVisible();
    await page.clock.runFor(850);
    await options.click();
    await expect(options).toHaveAttribute("aria-expanded", "true");
    await expect(video).toBeChecked({ checked: !allowed });
    await expect(video).toHaveAccessibleDescription(/any recorded part of this call/);
    const stage = await page.locator(".call-stage").boundingBox();
    await options.press("Alt+Tab");
    await expect(video).toBeFocused();
    await expect(page.locator(".call-hint")).toContainText(/future calls.*pending video reviews/);
    expect(await page.locator(".call-stage").boundingBox()).toEqual(stage);
    await video.press("Alt+Tab");
    await expect(tips).toBeFocused();
    await expect(page.locator(".call-hint")).toContainText("Show one quiet hint");
    await video.setChecked(allowed);
    await tips.uncheck();
    await expect(preview).toBeInViewport({ ratio: 1 });
    const bar = await page.locator(".call-options").boundingBox();
    if (!bar) throw new Error("Missing options");
    expect((await preview.boundingBox())?.y).toBeGreaterThanOrEqual(bar.y + bar.height);
    await expect(page.locator(".call-controls")).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Mute", exact: true })).toBeEnabled();
    await options.click();
    await expect(page.locator(".call-hint")).not.toContainText("Show one quiet hint");
    await press(page, "Turn off camera");
    await expect(preview).toHaveCount(0);
    const camera = page.getByRole("button", { name: "Turn on camera" });
    await expect(camera).toHaveAccessibleDescription(
      allowed ? /Astra can request frames/ : /won’t receive video/,
    );
    await camera.click();
    await expect(preview).toBeVisible();
    await options.click();
    await expect(video).toBeChecked({ checked: allowed });
    await expect(tips).not.toBeChecked();
    await set(page, "signal", "speech");
    await page.clock.runFor(1000);
    await reply(page);
    await set(page, "signal", "silent");
    await page.clock.runFor(900);
    await hangUp(page);
    const call = await settle(page);
    expect(call.video).toBe(true);
    expect(call.reviewVideo).toBe(allowed);
    expect((await requests(page)).map((request) => request.video)).toEqual([allowed]);
    expect(!!call.review?.videoFrames.length).toBe(allowed);
    expect(await stored(page, "micStarts")).toBe("1");
    await page.reload();
    await begin(page);
    await options.click();
    await expect(video).toBeChecked({ checked: allowed });
    await expect(tips).not.toBeChecked();
  });
}

for (const platform of ["windows", "linux"] as const) {
  test(`Astra calls on ${platform} omit the unsupported video preference`, async ({ page }) => {
    await ready(page, {}, { platform });
    await begin(page);
    await expect(page.locator(".camera-button")).toBeDisabled();
    await press(page, "Call options");
    await expect(page.getByRole("switch")).toHaveCount(1);
    await expect(page.getByRole("switch", { name: "Live tips" })).toBeChecked();
    expect(await stored(page, "cameraAccess")).toBeNull();
  });
}

test("Luna offers live tips alone in Arabic without prompting for camera access", async ({
  page,
}) => {
  await ready(page, {}, {}, { reviewer: "gpt-6-luna", appLanguage: "ar", liveCue: false });
  await press(page, "ابدأ");
  await finishOpening(page);
  await press(page, "خيارات المكالمة");
  await expect(page.getByRole("switch")).toHaveCount(1);
  const tips = page.getByRole("switch", { name: "تلميحات أثناء المكالمة" });
  await expect(tips).not.toBeChecked();
  await tips.check();
  await expect(tips).toBeChecked();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".camera-preview")).toHaveCount(0);
});
