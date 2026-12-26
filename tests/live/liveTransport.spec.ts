import { expect, type Page, test } from "@playwright/test";
import { installLocalPeer } from "../mocks/localPeer";
import { begin, hangUp, ready, reply } from "../support/conversation";
import { press } from "../support/desktop";
import { stored } from "../support/features";

async function videoOn(page: Page) {
  await press(page, "Turn on camera");
  await page.getByRole("dialog").getByRole("button", { name: "Turn on camera" }).click();
  await expect(page.getByRole("img", { name: "Your camera preview" })).toBeVisible();
}

async function tracks(page: Page) {
  return page.evaluate(async () => {
    const rows = (await window.archiveNative("archive_list", {})) as { id: string }[];
    const raw = (await window.archiveNative("archive_media", {
      id: rows[0]?.id,
      startMs: 0,
      endMs: 30000,
    })) as { data: string; track: string }[];
    return [
      ...new Set(
        raw
          .filter((chunk) =>
            atob(chunk.data)
              .split("")
              .some((value) => value.charCodeAt(0) > 0),
          )
          .map((chunk) => chunk.track),
      ),
    ].sort();
  });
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
  expect(await tracks(page)).toEqual(["camera", "partner", "you"]);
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

test("Live negotiates audio, data and optional H.264 with a local WebRTC peer", async ({
  page,
}) => {
  test.slow();
  await ready(page, {}, { realPeer: true });
  const video = await page.evaluate(() => {
    const codecs = globalThis.RTCRtpSender?.getCapabilities?.("video")?.codecs;
    return (
      !!HTMLCanvasElement.prototype.captureStream &&
      !!codecs?.some((c) => c.mimeType.toLowerCase() === "video/h264")
    );
  });
  await page.evaluate(installLocalPeer, video);
  await press(page, "Start");
  await expect
    .poll(() => stored(page, "negotiated"), { timeout: 10000 })
    .toBe(video ? "audio,video" : "audio");
  await expect
    .poll(async () => Number(await stored(page, "openingPackets")), { timeout: 4500 })
    .toBeGreaterThan(0);
  await expect(page.locator(".live-caption p").first()).toContainText("Tuesday");
  expect(Number(await stored(page, "openingEnergy"))).toBeLessThan(1e-6);
  expect(await stored(page, "earlyVideo")).toBeNull();
  await expect.poll(() => stored(page, "live-signal")).toBe("tone");
  if (video) {
    await videoOn(page);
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
  expect(await tracks(page)).toEqual(video ? ["camera", "partner", "you"] : ["partner", "you"]);
});
