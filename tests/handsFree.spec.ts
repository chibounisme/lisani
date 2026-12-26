import { expect, test } from "@playwright/test";
import { begin, openRehearsal, ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { stored } from "./features";
import { installLocalPeer } from "./localPeer";

test("fresh calls stream speech, use one mute button and listen after the partner replies", async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("openaiSaved", "yes");
    localStorage.setItem(
      "lisani.preferences.v1",
      JSON.stringify({ partner: { provider: "openai" } }),
    );
  });
  await openDesktop(page, { mac: true });
  await openRehearsal(page);
  await begin(page);
  const row = page.locator(".call-controls");
  await expect(row.getByRole("button")).toHaveCount(4);
  await expect(row.getByRole("button", { name: "Mute" })).toBeEnabled();
  await expect(row.locator(".lucide-square, .lucide-send")).toHaveCount(0);
  await expect(page.getByRole("meter")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("live-model-reply")));
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  await expect.poll(() => stored(page, "micStarts")).toBe("2");
  await press(page, "Mute");
  await expect(page.getByRole("meter")).toHaveCount(0);
  await press(page, "Unmute");
  await expect(page.getByRole("meter")).toBeVisible();
  await press(page, "End call");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("meter")).toHaveCount(0);
  await press(page, "Cancel");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
});

test("a WebRTC partner hears live input before the turn finishes and only silence on mute", async ({
  page,
  browserName,
}) => {
  test.slow();
  await ready(page, { mode: "natural" }, { mac: true, realPeer: true });
  const supported = await page.evaluate(() =>
    Boolean(
      window.RTCPeerConnection && window.AudioContext?.prototype.createMediaStreamDestination,
    ),
  );
  if (!supported) {
    expect(browserName).toBe("webkit");
    expect(process.platform).toBe("win32");
    await press(page, "Start");
    await expect(page.getByRole("alert")).toContainText("Live audio is unavailable");
    return;
  }
  await page.evaluate(installLocalPeer, false);
  await page.evaluate(() => {
    const invoke = window.features.invoke;
    const card = document.createElement("canvas");
    const brush = card.getContext("2d");
    let nextFrame = 0;
    const tone = btoa(
      Array.from({ length: 400 }, (_, i) => {
        const sample = Math.round(Math.sin((i * Math.PI) / 20) * 10000);
        return String.fromCharCode(sample & 255, (sample >> 8) & 255);
      }).join(""),
    );
    window.features.invoke = async (cmd, args) => {
      const value = await invoke(cmd, args);
      if (
        cmd === "meter" &&
        args?.liveId &&
        value &&
        typeof value === "object" &&
        "live" in value
      ) {
        const frames = [];
        if (
          brush &&
          document.querySelector(".camera-button[aria-pressed=true]") &&
          performance.now() >= nextFrame
        ) {
          brush.fillStyle = nextFrame ? "navy" : "gold";
          brush.fillRect(0, 0, 300, 150);
          frames.push({
            atMs: nextFrame ? 200 : 0,
            jpeg: card.toDataURL("image/jpeg").split(",")[1],
          });
          nextFrame = performance.now() + 200;
        }
        return { ...value, live: { audio: tone, frames } };
      }
      return value;
    };
  });
  await press(page, "Start");
  await expect.poll(() => stored(page, "negotiated"), { timeout: 10000 }).toMatch(/^audio/);
  if (browserName === "webkit" && process.platform !== "darwin") {
    await press(page, "End call");
    await page.getByRole("dialog").getByRole("button", { name: "End call" }).click();
    await expect(page.getByRole("button", { name: "Start", exact: true })).toBeVisible();
    return;
  }
  await expect(page.getByRole("meter")).toBeVisible({ timeout: 10000 });
  await page.evaluate(() => window.dispatchEvent(new Event("observe-live")));
  await expect.poll(() => stored(page, "live-signal")).toBe("tone");
  expect(await stored(page, "finished")).toBeNull();
  await press(page, "Mute");
  await expect.poll(() => stored(page, "live-signal")).toBe("quiet");
  expect(await stored(page, "live-video")).toBeNull();
  const video = (await stored(page, "negotiated")) === "audio,video";
  if (video) {
    await press(page, "Turn on camera");
    await page.getByRole("dialog").getByRole("button", { name: "Turn on camera" }).click();
  }
  await press(page, "Unmute");
  await expect.poll(() => stored(page, "live-signal")).toBe("tone");
  if (video) await expect.poll(() => stored(page, "live-video")).toBe("received");
  await page.evaluate(() => window.dispatchEvent(new Event("reply-live")));
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  expect(await stored(page, "clip-cue")).toBeNull();
  await expect.poll(() => stored(page, "micStarts")).toBe("3");
  await press(page, "Mute");
  await expect.poll(() => stored(page, "live-signal")).toBe("quiet");
});

test("changing the camera during listening never sends a partial answer or unmutes a muted mic", async ({
  page,
}) => {
  await ready(page, { mode: "natural" }, { mac: true });
  await page.evaluate(() => sessionStorage.setItem("cameraAccess", "yes"));
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  const camera = page.locator(".camera-button");
  await expect(camera).toHaveAttribute("aria-pressed", "false");
  await camera.click();
  const consent = page.getByRole("dialog", { name: "Turn on your camera?" });
  await expect(consent).toContainText("OpenAI");
  await expect(camera).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("meter")).toHaveCount(0);
  await consent.getByRole("button", { name: "Turn on camera" }).click();
  await expect(camera).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => stored(page, "micStarts")).toBe("2");
  await expect(page.getByRole("meter")).toBeVisible();
  await press(page, "Mute");
  await camera.click();
  await expect(camera).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  expect(await stored(page, "micStarts")).toBe("2");
  expect(await stored(page, "finished")).toBeNull();
});

test("a failed quality check mutes without claiming a streamed answer stayed local", async ({
  page,
}) => {
  await ready(page, { mode: "natural" });
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await page.evaluate(() => {
    sessionStorage.setItem("noSpeech", "yes");
    window.dispatchEvent(new Event("live-model-reply"));
  });
  await expect(page.getByRole("alert")).toContainText("won’t appear in your review");
  await expect(page.getByRole("alert")).not.toContainText("Nothing sent");
  await expect(page.getByRole("meter")).toHaveCount(0);
  await press(page, "Unmute");
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});
