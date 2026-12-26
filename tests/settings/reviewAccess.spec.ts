import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, ready, reply, signalReply } from "../support/conversation";
import { press } from "../support/desktop";
import { stored } from "../support/features";
import { latest, requests, set, settle } from "../support/sessions";

async function hold(page: Page, camera = false, reviewer = "gpt-6.3-astra") {
  await ready(page, {}, {}, { reviewer });
  await set(page, "reviewDelay");
  await begin(page);
  if (camera) {
    await set(page, "cameraAccess");
    await press(page, "Turn on camera");
    await page.getByRole("dialog").getByRole("button", { name: "Turn on camera" }).click();
    await expect(page.getByRole("img", { name: "Your camera preview" })).toBeVisible();
  }
  await page.clock.runFor(850);
  await reply(page);
  await hangUp(page);
  await expect.poll(() => stored(page, "reviewState")).toBe("waiting");
  expect((await requests(page))[0]).toMatchObject({ model: reviewer, video: camera });
  await press(page, "Settings");
}

async function stopped(page: Page) {
  await expect.poll(() => stored(page, "reviewState")).toBe("cancelled");
  await settle(page, "cancelled");
  await page.evaluate(() => window.dispatchEvent(new Event("review-continue")));
  await page.clock.runFor(600);
  expect((await latest(page)).review?.state).toBe("cancelled");
  expect(await requests(page)).toHaveLength(1);
}

test("turning off video stops pending camera access and keeps the local replay", async ({
  page,
}) => {
  await hold(page, true);
  await page.getByRole("switch", { name: "Include video in Astra reviews" }).uncheck();
  await stopped(page);
  await expect(page.getByText(/Requests already sent may still be billed/)).toBeVisible();
  expect((await latest(page)).video).toBe(true);
});

test("turning off video leaves an audio-only review running", async ({ page }) => {
  await hold(page);
  await page.getByRole("switch", { name: "Include video in Astra reviews" }).uncheck();
  await page.evaluate(() => window.dispatchEvent(new Event("review-continue")));
  await settle(page);
  expect(await stored(page, "cancelledReview")).toBeNull();
  expect(await requests(page)).toHaveLength(1);
});

test("disconnecting stops a text review without erasing the saved key", async ({ page }) => {
  await hold(page, false, "gpt-6-luna");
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
