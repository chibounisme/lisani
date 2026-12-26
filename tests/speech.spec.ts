import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, openArabicRehearsal, openRehearsal, ready, reply } from "./conversation";
import { openDesktop, press } from "./desktop";
import { stored } from "./features";

function camera(page: Page, on = false) {
  return page.getByRole("button", { name: on ? "Turn off camera" : "Turn on camera", pressed: on });
}

async function requestCamera(page: Page) {
  await camera(page).click();
  expect(await stored(page, "requestedCamera")).toBeNull();
  await page.getByRole("dialog").getByRole("button", { name: "Turn on camera" }).click();
}

async function enableCamera(page: Page) {
  await requestCamera(page);
  await expect(camera(page, true)).toBeVisible();
}

async function observeCapture(page: Page, permission: "grant" | "deny" | "pending") {
  await page.evaluate((permission) => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = bridge.invoke.bind(bridge);
    bridge.invoke = async (command: string, args: Record<string, unknown>) => {
      if (command === "camera_access") {
        sessionStorage.setItem("requestedCamera", String(args.confirmed));
        if (permission === "pending") {
          await new Promise((resolve) =>
            window.addEventListener("grant-camera", resolve, { once: true }),
          );
        }
        sessionStorage.setItem("cameraAccess", permission === "deny" ? "no" : "yes");
      }
      if (command === "start_recording") {
        sessionStorage.setItem("recordCamera", String(args.camera === true));
        if (args.camera && sessionStorage.getItem("cameraFailed"))
          throw "Camera unavailable. Check access or turn the camera off and try again.";
      }
      if (
        ["speech_status", "request_speech_access", "live_transcript", "transcribe"].includes(
          command,
        )
      )
        sessionStorage.setItem("localRecognizer", command);
      return invoke(command, args);
    };
  }, permission);
}

test("audio replies run without requesting a camera or local recognizer", async ({ page }) => {
  await ready(page, {}, { mac: true });
  await observeCapture(page, "deny");
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Call settings" })).toHaveCount(0);
  await expect(page.getByText(/API charges apply while connected/)).toHaveCount(0);
  await expect(camera(page)).toHaveCount(0);
  await begin(page);
  await expect(camera(page)).toBeVisible();
  await reply(page);
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "requestedCamera")).toBeNull();
  expect(await stored(page, "recordCamera")).toBe("false");
  expect(await stored(page, "localRecognizer")).toBeNull();
});

test("denied camera access still allows voice replies in the same call", async ({ page }) => {
  await ready(page, {}, { mac: true });
  await observeCapture(page, "deny");
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await requestCamera(page);
  await expect(page.getByRole("alert")).toContainText("Camera unavailable");
  await expect(camera(page)).toBeEnabled();
  expect(await stored(page, "requestedCamera")).toBe("true");
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "micStarts")).toBe("2");
  expect(await stored(page, "finished")).toBeNull();
  await reply(page);
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "recordCamera")).toBe("false");
});

test("camera capture waits for consent and Escape mutes without finishing the answer", async ({
  page,
}) => {
  await ready(page, {}, { mac: true });
  await observeCapture(page, "pending");
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await requestCamera(page);
  await expect(camera(page)).toBeDisabled();
  await expect(page.getByRole("meter")).toHaveCount(0);
  expect(await stored(page, "recordCamera")).toBe("false");
  expect(await stored(page, "micStarts")).toBe("1");
  await page.evaluate(() => window.dispatchEvent(new Event("grant-camera")));
  await expect(camera(page, true)).toBeVisible();
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "recordCamera")).toBe("true");
  expect(await stored(page, "micStarts")).toBe("2");
  await expect(page.getByRole("combobox", { name: "Microphone" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Mute", exact: true })).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("meter")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  expect(await stored(page, "finished")).toBeNull();
  expect(await stored(page, "canceled")).toBe("yes");
  expect(await stored(page, "conversationReplies")).toBe("1");
  await hangUp(page);
  await openRehearsal(page);
  await begin(page);
  await expect(camera(page)).toBeEnabled();
});

test("permission from a closed call cannot turn on a new call’s camera", async ({ page }) => {
  await ready(page, {}, { mac: true });
  await observeCapture(page, "pending");
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await requestCamera(page);
  await expect(camera(page)).toBeDisabled();
  await hangUp(page);
  await openRehearsal(page);
  await begin(page);
  await page.evaluate(() => window.dispatchEvent(new Event("grant-camera")));
  await expect(camera(page)).toBeEnabled();
  await reply(page);
  expect(await stored(page, "recordCamera")).toBe("false");
});

test("hosts without camera support keep voice controls", async ({ page }) => {
  await ready(page, {}, { mac: false });
  await begin(page);
  await expect(camera(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Mute", exact: true })).toBeEnabled();
  await expect(page.getByRole("meter")).toBeVisible();
});

test("a camera-enabled reply sends once with the selected microphone", async ({ page }) => {
  await ready(page, {}, { mac: true });
  await observeCapture(page, "grant");
  const jpeg = readFileSync("src-tauri/src/camera/gray.jpg", "base64");
  await page.evaluate((jpeg) => {
    sessionStorage.setItem("liveFrames", JSON.stringify([{ atMs: 0, jpeg }]));
  }, jpeg);
  await begin(page);
  await page.getByRole("combobox", { name: "Microphone" }).selectOption("usb");
  await enableCamera(page);
  await press(page, "Unmute");
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(page.locator(".input-source bdi")).toHaveText("USB microphone");
  expect(await stored(page, "recordCamera")).toBe("true");
  await reply(page);
  expect(await stored(page, "conversationReplies")).toBe("2");
  await camera(page, true).click();
  await expect(camera(page)).toBeEnabled();
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "requestedCamera")).toBe("false");
  await reply(page);
  expect(await stored(page, "conversationReplies")).toBe("3");
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "recordCamera")).toBe("false");
});

test("turning off the camera before the first take revokes consent", async ({ page }) => {
  await ready(page, {}, { mac: true });
  await observeCapture(page, "grant");
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await press(page, "Mute");
  await enableCamera(page);
  await camera(page, true).click();
  await expect(camera(page)).toBeEnabled();
  expect(await stored(page, "requestedCamera")).toBe("false");
  await reply(page);
  expect(await stored(page, "recordCamera")).toBe("false");
});

test("a failed camera start never silently sends an audio-only reply", async ({ page }) => {
  await ready(page, {}, { mac: true });
  await observeCapture(page, "grant");
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("cameraFailed", "yes"));
  await enableCamera(page);
  await expect(page.getByRole("alert")).toContainText("Camera unavailable");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  await expect(page.getByRole("meter")).toHaveCount(0);
  expect(await stored(page, "recordCamera")).toBe("true");
  expect(await stored(page, "micStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("a camera error in an Arabic rehearsal gives a localized recovery step", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await page.addInitScript(() => {
    sessionStorage.setItem("openaiSaved", "yes");
    sessionStorage.setItem("cameraFailed", "yes");
    localStorage.setItem(
      "lisani.preferences.v1",
      JSON.stringify({ appLanguage: "ar", partner: { provider: "openai", mode: "manual" } }),
    );
  });
  await openDesktop(page, { mac: true });
  await openArabicRehearsal(page);
  await observeCapture(page, "grant");
  await press(page, "ابدأ");
  await expect(page.getByRole("meter")).toBeVisible();
  await press(page, "تشغيل الكاميرا");
  await page.getByRole("dialog").getByRole("button", { name: "تشغيل الكاميرا" }).click();
  await expect(page.getByRole("button", { name: "إيقاف الكاميرا" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("alert")).toContainText("تحقّق من إذن استخدامها");
  await expect(page.getByRole("button", { name: "إلغاء الكتم" })).toBeInViewport({ ratio: 1 });
  expect(await stored(page, "micStarts")).toBe("1");
  await expect(page.getByRole("meter")).toHaveCount(0);
});

test("a former transcript-only preference cannot silently start sharing audio", async ({
  page,
}) => {
  await openDesktop(page);
  await page.evaluate(() => {
    sessionStorage.setItem("openaiSaved", "yes");
    localStorage.setItem(
      "lisani.preferences.v1",
      JSON.stringify({ partner: { provider: "openai", openai: "gpt-6-luna" } }),
    );
  });
  await page.reload();
  await openRehearsal(page);
  await press(page, "Start");
  await expect(page.getByRole("dialog", { name: "Connect to OpenAI" })).toBeVisible();
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "sceneShared")).toBeNull();
  await expect(page.getByRole("button", { name: "Connect", exact: true })).toBeEnabled();
  expect(await stored(page, "provider_status")).toBeNull();
  await expect(page.getByLabel("Conversation model")).toHaveCount(0);
  await expect(page.getByText("Allow English speech recognition")).toHaveCount(0);
});
