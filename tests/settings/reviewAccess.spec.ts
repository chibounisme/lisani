import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, ready, reply, signalReply } from "../support/conversation";
import { press } from "../support/desktop";
import { stored } from "../support/features";
import { latest, requests, set, settle } from "../support/sessions";

async function hold(
  page: Page,
  { camera = false, reviewer = "gpt-6.3-astra", reviewVideo = true } = {},
) {
  await ready(page, {}, {}, { reviewer, reviewVideo });
  await set(page, "reviewDelay");
  await begin(page);
  if (camera) {
    await set(page, "cameraAccess");
    await press(page, "Turn on camera");
    await expect(page.getByRole("img", { name: "Your camera preview" })).toBeVisible();
  }
  await page.clock.runFor(850);
  await reply(page);
  await hangUp(page);
  await expect.poll(() => stored(page, "reviewState")).toBe("waiting");
  expect((await requests(page))[0]).toMatchObject({
    model: reviewer,
    video: camera && reviewVideo,
  });
}

async function stopped(page: Page) {
  await expect.poll(() => stored(page, "reviewState")).toBe("cancelled");
  await settle(page, "cancelled");
  await page.evaluate(() => window.dispatchEvent(new Event("review-continue")));
  await page.clock.runFor(600);
  expect((await latest(page)).review?.state).toBe("cancelled");
  expect(await requests(page)).toHaveLength(1);
}

test("turning off video stops a camera review but leaves an explicit audio-only retry running", async ({
  page,
}) => {
  await hold(page, { camera: true });
  await press(page, "Call details");
  const dialog = page.getByRole("dialog", { name: "Call details" });
  const video = dialog.getByRole("switch", { name: "Include video in Astra reviews" });
  await expect(video).toBeChecked();
  await expect(video).toHaveAccessibleDescription(/future calls.*stops all pending video reviews/);
  await video.uncheck();
  await stopped(page);
  await expect(dialog).toContainText("Requests already sent may still be billed");
  expect(await latest(page)).toMatchObject({ video: true, reviewVideo: true });

  await press(page, "Retry review");
  await expect.poll(() => stored(page, "reviewState")).toBe("waiting");
  expect((await requests(page))[1]?.video).toBe(false);
  await press(page, "Call details");
  await expect(video).not.toBeChecked();
  await video.check();
  await video.uncheck();
  await page.evaluate(() => window.dispatchEvent(new Event("review-continue")));
  await settle(page);
  await video.check();
  await page.clock.runFor(600);
  expect(await requests(page)).toHaveLength(2);
});

for (const camera of [false, true]) {
  test(`Call details cannot add video to a ${camera ? "private recording" : "voice call"}`, async ({
    page,
  }) => {
    await hold(page, { camera, reviewVideo: !camera });
    await press(page, "Call details");
    await expect(page.getByRole("dialog", { name: "Call details" })).toBeVisible();
    await expect(page.getByRole("switch", { name: "Include video in Astra reviews" })).toHaveCount(
      0,
    );
    await page.evaluate(() => window.dispatchEvent(new Event("review-continue")));
    const call = await settle(page);
    expect(call).toMatchObject({ video: camera, reviewVideo: false });
    expect(await stored(page, "cancelledReview")).toBeNull();
    expect(await requests(page)).toHaveLength(1);
  });
}

test("disconnecting stops a text review without erasing the saved key", async ({ page }) => {
  await hold(page, { reviewer: "gpt-6-luna" });
  await press(page, "Settings");
  await press(page, "Disconnect");
  await stopped(page);
  expect(await stored(page, "openaiSaved")).toBe("yes");
});

test("switching to Luna in Arabic stops Astra without automatically sending text", async ({
  page,
}) => {
  await ready(page, {}, {}, { appLanguage: "ar" });
  await set(page, "reviewDelay");
  await press(page, "ابدأ");
  await expect(page.getByRole("meter")).toBeVisible();
  await page.clock.runFor(850);
  await signalReply(page);
  await expect(page.locator(".live-caption p").first()).toContainText("الخميس");
  await hangUp(page, "ar");
  await expect.poll(() => stored(page, "reviewState")).toBe("waiting");
  await press(page, "الإعدادات");
  await page.getByRole("combobox", { name: "نموذج المراجعة" }).selectOption("gpt-6-luna");
  await stopped(page);
  await expect(page.getByText(/قد تُحتسب تكلفة الطلبات المرسلة/)).toBeVisible();
});
