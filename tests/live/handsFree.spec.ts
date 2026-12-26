import { expect, test } from "@playwright/test";
import { installLocalPeer } from "../mocks/localPeer";
import { begin, ready, reply } from "../support/conversation";
import { press } from "../support/desktop";
import { stored } from "../support/features";

test("a WebRTC partner hears live input through replies and only silence on mute", async ({
  page,
}) => {
  test.slow();
  await ready(page, {}, { realPeer: true });
  await page.evaluate(installLocalPeer, false);
  await press(page, "Start");
  await expect.poll(() => stored(page, "negotiated"), { timeout: 10000 }).toMatch(/^audio/);
  await expect(page.getByRole("meter")).toBeVisible({ timeout: 10000 });
  await expect.poll(() => stored(page, "live-signal")).toBe("tone");
  await press(page, "Mute");
  await expect.poll(() => stored(page, "live-signal")).toBe("quiet");
  await expect(page.locator(".camera-button")).toBeDisabled();
  expect(await stored(page, "live-video")).toBeNull();
  await press(page, "Unmute");
  await expect.poll(() => stored(page, "live-signal")).toBe("tone");
  await page.evaluate(() => window.dispatchEvent(new Event("reply-live")));
  await expect(page.locator(".live-caption p").last()).toHaveText("Thursday works.");
  await expect(page.locator(".live-caption p").first()).toHaveText("What time on Thursday?");
  expect(await stored(page, "clip-cue")).toBeNull();
  expect(await stored(page, "micStarts")).toBe("2");
  await press(page, "Mute");
  await expect.poll(() => stored(page, "live-signal")).toBe("quiet");
});

test("sharing video never cycles a healthy microphone or unmutes a paused one", async ({
  page,
}) => {
  await ready(page);
  await page.evaluate(() => sessionStorage.setItem("cameraAccess", "yes"));
  await begin(page);
  const camera = page.locator(".camera-button");
  await expect(camera).toHaveAttribute("aria-pressed", "false");
  await camera.click();
  const consent = page.getByRole("dialog", { name: "Turn on your camera?" });
  await expect(consent).toContainText("OpenAI");
  await expect(camera).toHaveAttribute("aria-pressed", "false");
  await consent.getByRole("button", { name: "Turn on camera" }).click();
  await expect(page.getByRole("img", { name: "Your camera preview" })).toBeVisible();
  expect(await stored(page, "micStarts")).toBe("1");
  await expect(page.getByRole("meter")).toBeVisible();
  await press(page, "Mute");
  await expect.poll(() => stored(page, "recordCamera")).toBe("false");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  expect(await stored(page, "micStarts")).toBe("1");
});

test("a quiet interval leaves the microphone available through a brief acknowledgment", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await page.evaluate(() => sessionStorage.setItem("noSpeech", "yes"));
  await expect(page.getByRole("meter")).toHaveAttribute("value", "0");
  await reply(page);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.evaluate(() => sessionStorage.removeItem("noSpeech"));
  await expect(page.getByRole("meter")).toHaveAttribute("value", "50");
  expect(await stored(page, "micStarts")).toBe("1");
});
