import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, openArabicRehearsal, openRehearsal, ready, reply } from "./conversation";
import { openDesktop, press } from "./desktop";
import { stored } from "./features";

function camera(page: Page, on = false) {
  return page.getByRole("button", { name: on ? "Turn off camera" : "Turn on camera", pressed: on });
}

async function enableCamera(page: Page) {
  await camera(page).click();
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
  await expect(page.getByRole("button", { name: "OpenAI settings" })).toHaveCount(0);
  await expect(page.getByText(/API charges apply while connected/)).toHaveCount(0);
  await expect(camera(page)).toHaveCount(0);
  await begin(page);
  await expect(camera(page)).toBeVisible();
  await reply(page);
  expect(await stored(page, "announcedCamera")).toBe("false");
  expect(await stored(page, "requestedCamera")).toBeNull();
  expect(await stored(page, "recordCamera")).toBe("false");
  expect(await stored(page, "localRecognizer")).toBeNull();
});

test("denied camera access still allows voice replies in the same call", async ({ page }) => {
  await ready(page, {}, { mac: true });
  await observeCapture(page, "deny");
  await begin(page);
  await camera(page).click();
  await expect(page.getByRole("alert")).toContainText("Camera unavailable");
  await expect(camera(page)).toBeEnabled();
  expect(await stored(page, "requestedCamera")).toBe("true");
  expect(await stored(page, "micStarts")).toBeNull();
  await reply(page);
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "recordCamera")).toBe("false");
});

test("a camera take waits for consent and stops on Escape without sending", async ({ page }) => {
  await ready(page, {}, { mac: true });
  await observeCapture(page, "pending");
  await begin(page);
  await camera(page).click();
  await expect(camera(page)).toBeDisabled();
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeDisabled();
  await page.keyboard.press("Meta+Enter");
  expect(await stored(page, "recordCamera")).toBeNull();
  await page.evaluate(() => window.dispatchEvent(new Event("grant-camera")));
  await expect(camera(page, true)).toBeVisible();
  expect(await stored(page, "recordCamera")).toBeNull();
  await press(page, "Start speaking");
  await expect(page.getByText("Camera recording", { exact: true })).toBeVisible();
  expect(await stored(page, "recordCamera")).toBe("true");
  await expect(page.getByRole("combobox", { name: "Microphone" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Send reply" })).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(page.getByText("Camera recording", { exact: true })).toHaveCount(0);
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
  await camera(page).click();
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
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
});

test("a camera-enabled reply sends once with the selected microphone", async ({ page }) => {
  await ready(page, {}, { mac: true });
  await observeCapture(page, "grant");
  const jpeg = readFileSync("src-tauri/src/camera/gray.jpg", "base64");
  await page.evaluate((jpeg) => {
    sessionStorage.setItem("liveFrames", JSON.stringify([{ atMs: 0, jpeg }]));
  }, jpeg);
  await begin(page);
  await enableCamera(page);
  await page.getByRole("combobox", { name: "Microphone" }).selectOption("usb");
  await press(page, "Start speaking");
  await expect(page.locator(".input-source bdi")).toHaveText("USB microphone");
  await expect(page.getByText("Camera recording", { exact: true })).toBeVisible();
  await press(page, "Send reply");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  expect(await stored(page, "recordCamera")).toBe("true");
  expect(await stored(page, "conversationReplies")).toBe("2");
  expect(await stored(page, "announcedCamera")).toBe("true");
  await camera(page, true).click();
  await expect(camera(page)).toBeEnabled();
  await reply(page);
  await expect.poll(() => stored(page, "announcedCamera")).toBe("false");
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "recordCamera")).toBe("false");
});

test("turning off the camera before the first take revokes consent", async ({ page }) => {
  await ready(page, {}, { mac: true });
  await observeCapture(page, "grant");
  await begin(page);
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
  await enableCamera(page);
  await page.evaluate(() => sessionStorage.setItem("cameraFailed", "yes"));
  await press(page, "Start speaking");
  await expect(page.getByRole("alert")).toContainText("Camera unavailable");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
  expect(await stored(page, "micStarts")).toBeNull();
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
  await press(page, "ابدأ المحادثة");
  await press(page, "تشغيل الكاميرا");
  await expect(page.getByRole("button", { name: "إيقاف الكاميرا" })).toBeInViewport({ ratio: 1 });
  await press(page, "ابدأ التحدث");
  await expect(page.getByRole("alert")).toContainText("تحقّق من إذن استخدامها");
  await expect(page.getByRole("button", { name: "ابدأ التحدث" })).toBeInViewport({ ratio: 1 });
  expect(await stored(page, "micStarts")).toBeNull();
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
  await expect(page.getByRole("button", { name: "Set up AI partner" })).toBeVisible();
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "sceneShared")).toBeNull();
  await press(page, "Set up AI partner");
  await expect(page.getByRole("switch", { name: "Use OpenAI" })).not.toBeChecked();
  await expect(page.getByLabel("Conversation model")).toHaveCount(0);
  await expect(page.getByText("Allow English speech recognition")).toHaveCount(0);
});
