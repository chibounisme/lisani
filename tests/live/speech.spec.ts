import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, openRehearsal, ready, reply } from "../support/conversation";
import { press } from "../support/desktop";
import { stored } from "../support/features";

function camera(page: Page, on = false) {
  return page.getByRole("button", { name: on ? "Turn off camera" : "Turn on camera", exact: true });
}

async function requestCamera(page: Page) {
  expect(await stored(page, "requestedCamera")).toBeNull();
  await expect(camera(page)).toHaveAccessibleDescription(/OpenAI/);
  await camera(page).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

async function observeCapture(page: Page, permission: "grant" | "deny" | "pending") {
  await page.evaluate((permission) => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = bridge.invoke.bind(bridge);
    bridge.invoke = async (command: string, args: Record<string, unknown>) => {
      if (command === "camera_access" && args.confirmed) {
        sessionStorage.setItem("requestedCamera", "yes");
        if (permission === "pending")
          await new Promise((resolve) =>
            window.addEventListener("grant-camera", resolve, { once: true }),
          );
        sessionStorage.setItem("cameraAccess", permission === "deny" ? "no" : "yes");
      }
      if (
        ["speech_status", "request_speech_access", "live_transcript", "transcribe"].includes(
          command,
        )
      ) {
        sessionStorage.setItem("localRecognizer", command);
      }
      return invoke(command, args);
    };
  }, permission);
}

test("audio replies run without requesting a camera or local recognizer", async ({ page }) => {
  await ready(page);
  await observeCapture(page, "deny");
  await expect(camera(page)).toHaveCount(0);
  await begin(page);
  await expect(camera(page)).toBeVisible();
  await reply(page);
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "requestedCamera")).toBeNull();
  expect(await stored(page, "localRecognizer")).toBeNull();
  await expect(page.getByRole("img", { name: "Your camera preview" })).toHaveCount(0);
});

test("denied camera access still allows voice replies in the same call", async ({ page }) => {
  await ready(page);
  await observeCapture(page, "deny");
  await begin(page);
  await requestCamera(page);
  await expect(page.getByRole("alert")).toContainText("Camera unavailable");
  await expect(camera(page)).toBeEnabled();
  expect(await stored(page, "requestedCamera")).toBe("yes");
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "micStarts")).toBe("1");
  await reply(page);
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "recordCamera")).toBe("false");
});

test("permission does not stall the microphone and Escape stops both inputs", async ({ page }) => {
  await ready(page);
  await observeCapture(page, "pending");
  await begin(page);
  await requestCamera(page);
  await expect(page.getByText("Starting camera…")).toBeVisible();
  await expect(page.getByRole("meter")).toBeVisible();
  await reply(page);
  await page.evaluate(() => window.dispatchEvent(new Event("grant-camera")));
  await expect(page.getByRole("img", { name: "Your camera preview" })).toBeVisible();
  expect(await stored(page, "recordCamera")).toBe("true");
  expect(await stored(page, "micStarts")).toBe("1");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("meter")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  expect(await stored(page, "micStops")).toBe("1");
  expect(await stored(page, "recordCamera")).toBe("false");
  expect(await stored(page, "conversationReplies")).toBe("2");
});

test("permission from a closed call cannot turn on a new call’s camera", async ({ page }) => {
  await ready(page);
  await observeCapture(page, "pending");
  await begin(page);
  await requestCamera(page);
  await expect(page.getByText("Starting camera…")).toBeVisible();
  await hangUp(page);
  await expect(page.getByRole("region", { name: "Conversation timeline" })).toBeVisible();
  await openRehearsal(page);
  await begin(page);
  await page.evaluate(() => window.dispatchEvent(new Event("grant-camera")));
  await expect(camera(page)).toBeEnabled();
  await reply(page);
  expect(await stored(page, "recordCamera")).toBe("false");
  expect(await stored(page, "conversationStarts")).toBe("2");
});

test("a selected microphone continues through camera attachment and removal", async ({ page }) => {
  await ready(page);
  await observeCapture(page, "grant");
  await begin(page);
  await page.getByRole("combobox", { name: "Microphone" }).selectOption("usb");
  await expect(camera(page)).toBeDisabled();
  await press(page, "Unmute");
  await requestCamera(page);
  await expect(page.getByRole("img", { name: "Your camera preview" })).toBeVisible();
  await expect(page.locator(".input-source bdi")).toHaveText("USB microphone");
  expect(await stored(page, "liveDevice")).toBe("usb");
  await reply(page);
  expect(await stored(page, "conversationReplies")).toBe("2");
  await camera(page, true).click();
  await expect(camera(page)).toBeEnabled();
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(page.getByRole("meter")).toBeVisible();
  await reply(page);
  expect(await stored(page, "conversationReplies")).toBe("3");
  expect(await stored(page, "micStarts")).toBe("2");
  expect(await stored(page, "recordCamera")).toBe("false");
  expect(await stored(page, "liveContext")).toContain("historical");
});

test("turning the camera off while it opens prevents a late preview", async ({ page }) => {
  await ready(page);
  await observeCapture(page, "pending");
  await begin(page);
  await requestCamera(page);
  await expect.poll(() => stored(page, "requestedCamera")).toBe("yes");
  await camera(page, true).click();
  await expect.poll(() => stored(page, "recordCamera")).toBe("false");
  await page.evaluate(() => window.dispatchEvent(new Event("grant-camera")));
  await page.clock.runFor(500);
  await expect(camera(page)).toBeEnabled();
  await expect(page.locator(".camera-preview")).toHaveCount(0);
  await reply(page);
  expect(await stored(page, "recordCamera")).toBe("false");
  expect(await stored(page, "micStarts")).toBe("1");
});

test("a disconnected camera clears the preview and leaves the caller audible", async ({ page }) => {
  await ready(page);
  await observeCapture(page, "grant");
  await begin(page);
  await requestCamera(page);
  await expect(page.getByRole("img", { name: "Your camera preview" })).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("cameraAccess", "lost"));
  await expect(page.getByRole("alert")).toContainText("Camera unavailable");
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(page.getByRole("meter")).toBeVisible();
  await reply(page);
  expect(await stored(page, "recordCamera")).toBe("false");
  expect(await stored(page, "micStarts")).toBe("1");
});

test("Arabic camera recovery leaves voice controls within reach", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page, {}, {}, { appLanguage: "ar" });
  await observeCapture(page, "deny");
  await press(page, "ابدأ");
  await expect(page.getByRole("meter")).toBeVisible();
  await press(page, "تشغيل الكاميرا");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "تشغيل الكاميرا" })).toBeInViewport({
    ratio: 0.99,
  });
  await expect(page.getByRole("alert")).toContainText("الكاميرا غير متاحة");
  await expect(page.getByRole("button", { name: "كتم الصوت", exact: true })).toBeInViewport({
    ratio: 0.99,
  });
  expect(await stored(page, "micStarts")).toBe("1");
  await expect(page.getByRole("meter")).toBeVisible();
});
