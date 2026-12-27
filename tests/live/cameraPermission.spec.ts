import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, ready } from "../support/conversation";
import { press } from "../support/desktop";
import { command, stored } from "../support/features";
import { latest } from "../support/sessions";

test("keyboard focus explains camera use and cost before enabling video", async ({ page }) => {
  await ready(page);
  await page.evaluate(() => sessionStorage.setItem("cameraAccess", "yes"));
  await begin(page);
  const toggle = page.locator(".camera-button");
  await page.getByRole("button", { name: "Mute", exact: true }).focus();
  await page.keyboard.press("Alt+Shift+Tab");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAccessibleDescription(/OpenAI.*Astra.*audio/);
  const note = page.locator(".camera-privacy");
  await expect(note).toBeVisible();
  await expect(note).toContainText(/Astra.*audio/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("img", { name: "Your camera preview" })).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("img", { name: "Your camera preview" })).toBeVisible();
  await expect(note).toBeHidden();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("Arabic camera help follows the video review setting without asking twice", async ({
  page,
}) => {
  await ready(page, {}, {}, { appLanguage: "ar", reviewVideo: false });
  await page.evaluate(() => sessionStorage.setItem("cameraAccess", "yes"));
  await press(page, "ابدأ");
  const toggle = page.getByRole("button", { name: "تشغيل الكاميرا" });
  await expect(toggle).toHaveAccessibleDescription(/OpenAI.*لن يُرسَل الفيديو/);
  await toggle.click();
  await expect(page.locator(".camera-preview")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

async function openWithPrompt(page: Page, ar = false) {
  await ready(page, {}, {}, ar ? { appLanguage: "ar" } : {});
  if (ar) await press(page, "ابدأ");
  else await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await page.evaluate(() => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = bridge.invoke.bind(bridge);
    let asked = false;
    bridge.invoke = async (command: string, args: Record<string, unknown>) => {
      if (!asked && command === "request_camera_permission") {
        asked = true;
        sessionStorage.setItem("permissionSheet", "visible");
        Object.defineProperty(document, "hasFocus", { value: () => false, configurable: true });
        window.dispatchEvent(new Event("blur"));
        const granted = await new Promise<boolean>((resolve) =>
          window.addEventListener("permission-done", (e) => resolve((e as CustomEvent).detail), {
            once: true,
          }),
        );
        sessionStorage.setItem("cameraAccess", granted ? "yes" : "no");
        return granted ? "granted" : "denied";
      }
      return invoke(command, args);
    };
  });
  await page.clock.runFor(500);
  const name = ar ? "تشغيل الكاميرا" : "Turn on camera";
  await press(page, name);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => stored(page, "permissionSheet")).toBe("visible");
  await page.clock.runFor(1200);
  expect(await stored(page, "recordCamera")).not.toBe("true");
  expect(await stored(page, "micStops")).toBe("1");
}

for (const reason of [
  "hidden",
  "cancel",
  "Escape",
  "offline",
  "timeout",
  "discard",
  "quit",
  "ended",
]) {
  test(`a late camera grant after ${reason} cannot reopen the microphone`, async ({ page }) => {
    await openWithPrompt(page);
    if (reason === "hidden") {
      await page.evaluate(() => {
        Object.defineProperty(document, "hidden", { value: true, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
        Reflect.deleteProperty(document, "hidden");
      });
    }
    if (reason === "cancel") await press(page, "Turn off camera");
    if (reason === "Escape") await page.keyboard.press("Escape");
    if (reason === "offline") await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    if (reason === "discard" || reason === "quit") {
      if (reason === "discard") await press(page, "Discard call");
      else await command(page, "quit");
      await press(page, "Cancel");
    }
    if (reason === "ended") await hangUp(page);
    await answer(page, true);
    if (reason === "timeout") await page.clock.runFor(1250);
    await focus(page);
    await page.clock.runFor(500);
    await expect(page.locator(".camera-preview")).toHaveCount(0);
    if (reason !== "ended") {
      await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
    } else {
      await expect(page.locator(".conversation-timeline")).toBeVisible();
      expect((await latest(page)).reviewVideo).toBe(false);
    }
    expect(await stored(page, "micStarts")).toBe("1");
    expect(await stored(page, "recordCamera")).toBe("false");
  });
}

for (const ar of [false, true]) {
  test(`camera denial gives a settings path in ${ar ? "Arabic" : "English"} and preserves the call`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 760, height: 580 });
    await openWithPrompt(page, ar);
    await answer(page, false);
    await focus(page);
    await expect(page.getByRole("alert")).toContainText(ar ? "إعدادات النظام" : "System Settings");
    await expect(page.locator(".camera-preview")).toHaveCount(0);
    const unmute = page.getByRole("button", { name: ar ? "إلغاء الكتم" : "Unmute" });
    await expect(unmute).toBeInViewport({ ratio: 0.99 });
    await unmute.click();
    await expect(page.getByRole("meter")).toBeVisible();
    expect(await stored(page, "micStarts")).toBe("2");
    expect(await stored(page, "conversationStarts")).toBe("1");
    expect(await stored(page, "recordCamera")).toBe("false");
  });
}

function focus(page: Page) {
  return page.evaluate(() => {
    Reflect.deleteProperty(document, "hasFocus");
    window.dispatchEvent(new Event("focus"));
  });
}

function answer(page: Page, granted: boolean) {
  return page.evaluate((detail) => {
    window.dispatchEvent(new CustomEvent("permission-done", { detail }));
  }, granted);
}

for (const first of ["focus", "permission"]) {
  test(`granting the system camera sheet restores a visible preview when ${first} returns first`, async ({
    page,
  }) => {
    await openWithPrompt(page);
    if (first === "focus") await focus(page);
    await answer(page, true);
    if (first === "permission") {
      await page.clock.runFor(160);
      expect(await stored(page, "micStarts")).toBe("1");
      await focus(page);
    }
    await expect(page.getByRole("img", { name: "Your camera preview" })).toBeInViewport();
    await expect(page.getByRole("meter")).toBeVisible();
    await page.clock.runFor(550);
    await press(page, "Turn off camera");
    await press(page, "Turn on camera");
    await expect(page.getByRole("img", { name: "Your camera preview" })).toBeInViewport();
    await page.clock.runFor(420);
    expect(await stored(page, "micStarts")).toBe("2");
    await hangUp(page);
    await expect(page.locator(".conversation-timeline")).toBeVisible();
    const call = await latest(page);
    expect(call.ranges.camera.length).toBeGreaterThan(0);
    expect(call.ranges.you).toHaveLength(2);
  });
}
