import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, ready, reply } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";
import { installLocalPeer } from "./localPeer";

test("the simulated partner can exchange a turn without host media APIs", async ({ page }) => {
  await page.addInitScript(() => {
    for (const api of ["Audio", "AudioContext", "MediaStream", "RTCPeerConnection"])
      Object.defineProperty(window, api, { configurable: true, writable: true, value: undefined });
    Reflect.deleteProperty(HTMLCanvasElement.prototype, "captureStream");
  });
  await ready(page, {}, { mac: true });
  await page.evaluate(
    (jpeg) => {
      sessionStorage.setItem("cameraAccess", "yes");
      sessionStorage.setItem("liveFrames", JSON.stringify([{ atMs: 0, jpeg }]));
    },
    readFileSync("src-tauri/src/camera/gray.jpg", "base64"),
  );
  await begin(page);
  await press(page, "Turn on camera");
  await page.getByRole("dialog").getByRole("button", { name: "Turn on camera" }).click();
  await reply(page);
  await hangUp(page);
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("3");
});

async function checkUnavailable(page: Page) {
  await page.evaluate(() => {
    const invoke = window.conversation;
    window.conversation = (command, args) => {
      if (command === "live_offer") sessionStorage.setItem("offered", "yes");
      return invoke(command, args);
    };
  });
  await press(page, "Start");
  await expect(page.getByRole("alert")).toContainText("Live audio is unavailable");
  expect(await stored(page, "offered")).toBeNull();
  expect(await stored(page, "conversationReplies")).toBeNull();
  expect(await stored(page, "conversationState")).toBe("ended");
  await press(page, "Back");
  await expect(page.getByRole("button", { name: "Start" })).toBeEnabled();
}

test("missing Web Audio stops the conversation before the first offer", async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    Object.defineProperty(window, "AudioContext", { value: undefined });
  });
  await checkUnavailable(page);
});

test("an unavailable H.264 encoder leaves the call audio-only", async ({ page }) => {
  await ready(page, {}, { mac: true });
  await page.evaluate(() => {
    Object.defineProperty(RTCRtpSender, "getCapabilities", {
      value: () => ({ codecs: [{ mimeType: "video/VP8" }] }),
    });
  });
  await begin(page);
  await expect(page.getByRole("button", { name: "Turn on camera" })).toHaveCount(0);
  await reply(page);
  expect(await stored(page, "announcedCamera")).toBe("false");
});

// Both peers are local. Use a generated tone and colored cards in place of device input.
test("Live negotiates audio, data and video with a local WebRTC peer", async ({
  browserName,
  page,
}) => {
  test.slow();
  await ready(page, {}, { mac: true, realPeer: true });
  const available = await page.evaluate(() =>
    Boolean(
      window.RTCPeerConnection &&
        window.MediaStream &&
        window.AudioContext?.prototype.createMediaStreamDestination,
    ),
  );
  if (!available) {
    // The Windows WebKit test build lacks Web Audio. Exercise the actual refusal
    // there. The Windows desktop app uses WebView2, covered by Chromium below.
    expect(browserName).toBe("webkit");
    expect(process.platform).toBe("win32");
    await checkUnavailable(page);
    return;
  }
  const video = await page.evaluate(() => {
    const codecs = globalThis.RTCRtpSender?.getCapabilities?.("video")?.codecs;
    return (
      !!HTMLCanvasElement.prototype.captureStream &&
      (!codecs || codecs.some((codec) => codec.mimeType.toLowerCase() === "video/h264"))
    );
  });
  await page.evaluate(installLocalPeer, video);
  await press(page, "Start");
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem("negotiated")), { timeout: 10000 })
    .toBe(video ? "audio,video" : "audio");
  // WebKit binds host candidates to specific interfaces. Its loopback addresses cannot
  // complete local ICE on this harness. Verify offer, answer and cancellation there.
  if (browserName === "webkit" && process.platform !== "darwin") {
    await hangUp(page);
    await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
    return;
  }
  await expect
    .poll(async () => Number(await stored(page, "openingPackets")), { timeout: 4500 })
    .toBeGreaterThan(0);
  await expect(page.getByRole("heading", { name: /Tuesday/ })).toBeVisible({ timeout: 6000 });
  expect(Number(await stored(page, "openingEnergy"))).toBeLessThan(1e-6);
  expect(await stored(page, "earlyVideo")).toBeNull();
  expect(await stored(page, "micStarts")).toBeNull();
  if (video) {
    await press(page, "Turn on camera");
    await page.getByRole("dialog").getByRole("button", { name: "Turn on camera" }).click();
    await expect(page.getByRole("button", { name: "Turn off camera" })).toBeVisible();
  } else await expect(page.getByRole("button", { name: "Turn on camera" })).toHaveCount(0);
  await press(page, "Record");
  await press(page, "Send");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible({ timeout: 10000 });
  for (const kind of video ? ["audio", "video"] : ["audio"]) {
    await expect
      .poll(() => page.evaluate((k) => sessionStorage.getItem(`received-${k}`), kind))
      .toBe("yes");
  }
  expect(await stored(page, "heardTone")).toBe("yes");
  await hangUp(page);
  await press(page, "Answers");
  const marker = page.getByRole("button", { name: /Possible block with visible movement/ });
  if (!video) {
    await expect(page.getByRole("heading", { name: "Review", exact: true })).toBeVisible();
    await expect(marker).toHaveCount(0);
    return;
  }
  await marker.click();
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
});
