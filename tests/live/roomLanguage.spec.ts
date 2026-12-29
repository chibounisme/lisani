import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, ready } from "../support/conversation";
import { press } from "../support/desktop";
import { stored } from "../support/features";
import { set } from "../support/sessions";

async function switchToArabic(page: Page) {
  await page.evaluate(() => {
    const key = "lisani.preferences.v1";
    const settings = JSON.parse(localStorage.getItem(key) ?? "{}");
    localStorage.setItem(key, JSON.stringify({ ...settings, appLanguage: "ar" }));
    window.dispatchEvent(new StorageEvent("storage", { key }));
  });
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
}

test("changing the app language keeps the camera and microphone running", async ({ page }) => {
  await ready(page);
  await begin(page);
  await set(page, "cameraAccess");
  await page.evaluate(() => {
    const invoke = window.conversation;
    window.conversation = (cmd, args) => {
      if (cmd === "camera_access") {
        const changes = sessionStorage.getItem("cameraChanges") ?? "";
        sessionStorage.setItem("cameraChanges", changes + (args.confirmed ? "on" : "off"));
      }
      return invoke(cmd, args);
    };
  });
  await press(page, "Turn on camera");
  await expect(page.getByRole("img", { name: "Your camera preview" })).toBeVisible();
  await switchToArabic(page);
  await expect(page.getByRole("img", { name: "معاينة الكاميرا" })).toBeVisible();
  await page.clock.runFor(500);
  expect(await stored(page, "cameraChanges")).toBe("on");
  expect(await stored(page, "recordCamera")).toBe("true");
  expect(await stored(page, "micStarts")).toBe("1");
  await press(page, "إيقاف الكاميرا");
  await expect.poll(() => stored(page, "cameraChanges")).toBe("onoff");
});

test("an open camera permission error follows the app language", async ({ page }) => {
  await ready(page);
  await begin(page);
  await page.evaluate(() => {
    const invoke = window.conversation;
    window.conversation = (cmd, args) =>
      cmd === "request_camera_permission" ? Promise.resolve("denied") : invoke(cmd, args);
  });
  await press(page, "Turn on camera");
  await expect(page.getByRole("alert")).toContainText("System Settings");
  await switchToArabic(page);
  await expect(page.getByRole("alert")).toContainText("إعدادات النظام");
  expect(await stored(page, "micStarts")).toBe("1");
});

test("a failed call start explains the original error in the new language", async ({ page }) => {
  await ready(page);
  await page.evaluate(() => {
    const invoke = window.conversation;
    window.conversation = (cmd, args) =>
      cmd === "begin_conversation" ? Promise.reject("error.finishActivity") : invoke(cmd, args);
  });
  await press(page, "Start");
  await expect(page.getByRole("alert")).toHaveText(
    "Finish the current activity before starting a conversation.",
  );
  await switchToArabic(page);
  await expect(page.getByRole("alert")).toHaveText("أنهِ النشاط الحالي قبل بدء محادثة.");
  expect(await stored(page, "micStarts")).toBeNull();
});

test("the close failure and retry action change language together", async ({ page }) => {
  await ready(page);
  await begin(page);
  await set(page, "refuseClear");
  await hangUp(page);
  await expect(page.getByRole("alert")).toHaveText("Couldn’t close the audio session.");
  await switchToArabic(page);
  await expect(page.getByRole("alert")).toHaveText("تعذّر إنهاء جلسة الصوت.");
  await page.evaluate(() => sessionStorage.removeItem("refuseClear"));
  await press(page, "إعادة محاولة الإغلاق");
  await expect(page.locator(".conversation-timeline")).toBeVisible();
  expect(await stored(page, "conversationEnds")).toBe("1");
});
