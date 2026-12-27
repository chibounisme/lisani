import { expect, type Page, test } from "@playwright/test";
import { installLocalPeer } from "../mocks/localPeer";
import { recordedTracks } from "../mocks/silentMedia";
import { hangUp, ready } from "../support/conversation";
import { press } from "../support/desktop";
import { stored } from "../support/features";

async function checkEnergy(page: Page, key: string) {
  const energy = await stored(page, key);
  if (energy !== null) expect(Number(energy)).toBeLessThan(1e-6);
}

test("silent RTP packets, captions and optional H.264 reach a local peer", async ({ page }) => {
  test.slow();
  await ready(page, {}, { realPeer: true });
  const video = await page.evaluate(() => {
    const codecs = globalThis.RTCRtpSender?.getCapabilities?.("video")?.codecs;
    return (
      !!HTMLCanvasElement.prototype.captureStream &&
      !!codecs?.some((c) => c.mimeType.toLowerCase() === "video/h264")
    );
  });
  console.info(
    video ? "Testing silent audio and H.264" : "H.264 unavailable, testing silent audio",
  );
  await page.evaluate(installLocalPeer, video);
  await press(page, "Start");
  await expect
    .poll(() => stored(page, "negotiated"), { timeout: 10000 })
    .toBe(video ? "audio,video" : "audio");
  await expect
    .poll(async () => Number(await stored(page, "openingPackets")), { timeout: 4500 })
    .toBeGreaterThan(0);
  await expect(page.locator(".live-caption p").first()).toContainText("Tuesday");
  await checkEnergy(page, "openingEnergy");
  expect(await stored(page, "earlyVideo")).toBeNull();
  const opening = Number(await stored(page, "openingPackets"));
  await expect
    .poll(async () => Number(await stored(page, "silentPackets")))
    .toBeGreaterThan(opening);
  await checkEnergy(page, "totalEnergy");
  expect(await stored(page, "silentReceiver")).toBe("attached");
  if (video) {
    await press(page, "Turn on camera");
    await expect(page.getByRole("img", { name: "Your camera preview" })).toBeVisible();
    await expect.poll(() => stored(page, "live-video")).toBe("received");
    await test.step("H.264 packets keep arriving across camera toggles", async () => {
      const packets = async () => Number(await stored(page, "videoPackets"));
      for (let i = 0; i < 3; i++) {
        await press(page, "Turn off camera");
        await expect.poll(() => stored(page, "recordCamera")).toBe("false");
        const before = await packets();
        await press(page, "Turn on camera");
        await expect(page.getByRole("img", { name: "Your camera preview" })).toBeInViewport();
        await expect.poll(packets).toBeGreaterThan(before + 2);
      }
      const then = await packets();
      await expect.poll(packets, { timeout: 9000 }).toBeGreaterThan(then + 48);
      await expect(page.getByRole("img", { name: "Your camera preview" })).toBeVisible();
      await expect(page.getByRole("alert")).toHaveCount(0);
      await expect(page.getByRole("meter")).toBeVisible();
    });
  } else await expect(page.locator(".camera-button")).toBeDisabled();
  await page.evaluate(() => window.dispatchEvent(new Event("reply-live")));
  await expect(page.locator(".live-caption p").first()).toContainText("Thursday");
  expect(await stored(page, "clip-cue")).toBeNull();
  expect(await stored(page, "micStarts")).toBe("1");
  await hangUp(page);
  await expect(page.getByRole("region", { name: "Conversation timeline" })).toBeVisible();
  expect(await page.evaluate(recordedTracks, true)).toEqual(
    video ? ["camera", "partner", "you"] : ["partner", "you"],
  );
});
