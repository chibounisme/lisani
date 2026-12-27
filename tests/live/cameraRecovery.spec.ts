import { expect, type Page, test } from "@playwright/test";
import { callMessages } from "../../src/i18n/conversation";
import { begin, hangUp, ready, reply } from "../support/conversation";
import { press } from "../support/desktop";
import { stored } from "../support/features";
import { latest } from "../support/sessions";

async function request(page: Page, language: "ar" | "en" = "en") {
  const name = callMessages[language].cameraOn;
  await press(page, name);
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

for (const language of ["en", "ar"] as const) {
  test(`a broken sender keeps a visible camera and synchronized footage in ${language}`, async ({
    page,
  }) => {
    const text = callMessages[language];
    await page.setViewportSize({ width: 760, height: 580 });
    await ready(page, {}, {}, { appLanguage: language });
    await page.evaluate(() => {
      sessionStorage.setItem("cameraAccess", "yes");
      const add = RTCPeerConnection.prototype.addTransceiver;
      RTCPeerConnection.prototype.addTransceiver = function (...args) {
        const result = add.apply(this, args);
        result.sender.replaceTrack = () => new Promise<void>(() => {});
        return result;
      };
    });
    await press(page, language === "ar" ? "ابدأ" : "Start");
    await expect(page.getByRole("meter")).toBeVisible();
    await request(page, language);
    const preview = page.getByRole("img", { name: text.selfView });
    await expect(preview).toBeInViewport({ ratio: 0.99 });
    // The image decoder runs on wall time even when the browser clock jumps.
    await expect(page.getByText(text.videoDelayed)).toBeVisible({ timeout: 12_000 });
    await expect
      .poll(async () => (await latest(page)).ranges.camera.at(-1)?.[1] ?? 0)
      .toBeGreaterThan(9000);
    await expect(preview).toBeInViewport({ ratio: 0.99 });
    await expect(page.getByRole("button", { name: text.endCall })).toBeInViewport({ ratio: 0.99 });
    await expect(page.getByRole("meter")).toBeVisible();
    await press(page, text.cameraOff);
    await expect(page.getByText(text.videoDelayed)).toHaveCount(0);
    await expect.poll(() => stored(page, "recordCamera")).toBe("false");
    await hangUp(page, language);
    await expect(page.locator(".conversation-timeline")).toBeVisible();
    const call = await latest(page);
    expect(call.ranges.camera.length).toBeGreaterThan(0);
    expect(call.ranges.camera.at(-1)?.[1]).toBeGreaterThan(9000);
    expect(call.gaps.filter((g) => g.track === "camera")).toEqual([]);
  });
}

test("off and on before a pending native start cannot steal the new preview", async ({ page }) => {
  await ready(page);
  await begin(page);
  await page.evaluate(() => {
    sessionStorage.setItem("cameraAccess", "yes");
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = bridge.invoke.bind(bridge);
    bridge.invoke = async (cmd: string, args: Record<string, unknown>) => {
      if (cmd === "camera_access" && args.confirmed && args.attempt === 1) {
        sessionStorage.setItem("queued", "yes");
        await new Promise((resolve) =>
          window.addEventListener("finish-open", resolve, { once: true }),
        );
      }
      return invoke(cmd, args);
    };
  });
  await request(page);
  await expect.poll(() => stored(page, "queued")).toBe("yes");
  await press(page, "Turn off camera");
  await press(page, "Turn on camera");
  const preview = page.getByRole("img", { name: "Your camera preview" });
  await expect(preview).toBeInViewport();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-open")));
  await page.clock.runFor(4000);
  await expect(preview).toBeInViewport();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await reply(page);
  expect(await stored(page, "micStarts")).toBe("1");
  await hangUp(page);
  await expect(page.locator(".conversation-timeline")).toBeVisible();
  expect(await stored(page, "recordCamera")).toBe("false");
});
