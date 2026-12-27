import { expect, type Page, test } from "@playwright/test";
import { recordedTracks } from "../mocks/silentMedia";
import { begin, hangUp, ready, reply } from "../support/conversation";
import { press } from "../support/desktop";
import { stored } from "../support/features";

async function videoOn(page: Page) {
  await press(page, "Turn on camera");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("img", { name: "Your camera preview" })).toBeVisible();
}

test("the simulated partner exchanges audio without host media permissions", async ({ page }) => {
  await ready(page);
  await page.evaluate(() => sessionStorage.setItem("cameraAccess", "yes"));
  await begin(page);
  const preview = page.getByRole("img", { name: "Your camera preview" });
  await expect(preview).toHaveCount(0);
  await videoOn(page);
  await expect(preview).toBeInViewport({ ratio: 0.99 });
  expect(
    await preview.evaluate(
      (el) => (el as HTMLCanvasElement).getContext("2d")?.getImageData(0, 0, 1, 1).data[3],
    ),
  ).toBe(255);
  await reply(page);
  await expect(preview).toBeVisible();
  await press(page, "Mute");
  await expect(preview).toBeHidden();
  await expect.poll(() => stored(page, "recordCamera")).toBe("false");
  await press(page, "Unmute");
  await expect(page.getByRole("meter")).toBeVisible();
  await hangUp(page);
  await expect(page.getByRole("region", { name: "Conversation timeline" })).toBeVisible();
  expect(await page.evaluate(recordedTracks, false)).toEqual(["camera", "partner", "you"]);
  expect(await stored(page, "conversationReplies")).toBe("2");
});

test("missing Web Audio stops the conversation before the first offer", async ({ page }) => {
  await ready(page);
  await page.evaluate(() => Object.defineProperty(window, "AudioContext", { value: undefined }));
  await press(page, "Start");
  await expect(page.getByRole("alert")).toContainText("Live audio is unavailable");
  expect(await stored(page, "live_offer")).toBeNull();
  expect(await stored(page, "conversationReplies")).toBeNull();
  expect(await stored(page, "conversationState")).toBe("ended");
  await press(page, "Back to practice");
  await expect(page.getByRole("button", { name: "Start" })).toBeEnabled();
});

test("an unavailable H.264 encoder leaves a usable audio call", async ({ page }) => {
  await ready(page);
  await page.evaluate(() =>
    Object.defineProperty(RTCRtpSender, "getCapabilities", {
      value: () => ({ codecs: [{ mimeType: "video/VP8" }] }),
    }),
  );
  await begin(page);
  await expect(page.locator(".camera-button")).toBeDisabled();
  await reply(page);
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "cameraAccess")).toBeNull();
});
