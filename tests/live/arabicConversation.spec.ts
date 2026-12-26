import { expect, type Page, test } from "@playwright/test";
import { finishOpening, hangUp, ready, signalReply } from "../support/conversation";
import { type Options, press } from "../support/desktop";
import { command, enlargeText, stored } from "../support/features";

async function rehearsal(page: Page, partner: Record<string, unknown> = {}, options: Options = {}) {
  await ready(page, partner, options, { appLanguage: "ar" });
  if (page.viewportSize()?.width === 760) await enlargeText(page);
}

async function check(page: Page, step: string) {
  const issues = await page
    .locator(
      "main, .session-content, .turn, .recorder, .surface, .setup-panel, .actions, .setting, .player, .live-caption p, .dialogue, .call-controls, dialog, fieldset, button, .signal-row",
    )
    .evaluateAll((nodes) =>
      nodes.flatMap((node) => {
        const { left, right } = node.getBoundingClientRect();
        const label = `${node.tagName}.${node.className}`;
        if (node.scrollWidth > node.clientWidth + 1 || left < -1 || right > innerWidth + 1)
          return `${label} width`;
        if (
          node.matches("button, .focus, .turn, .recorder") &&
          node.scrollHeight > node.clientHeight + 1
        )
          return `${label} height`;
        return [];
      }),
    );
  expect.soft(issues, step).toEqual([]);
}
for (const height of [580, 691, 782]) {
  const small = height !== 782;
  test(`Arabic calls keep the prompt and mic still with mixed-script questions at ${height}px high`, async ({
    page,
  }) => {
    if (small) await page.setViewportSize({ width: 760, height });
    else await page.emulateMedia({ colorScheme: "dark", reducedMotion: "no-preference" });
    await rehearsal(page);
    await page.evaluate(() => {
      sessionStorage.setItem("conversationText", "هل يناسبك يوم الخميس A-42؟ ".repeat(30));
      sessionStorage.setItem("signal", "clip");
      sessionStorage.setItem("deviceName", "ميكروفون الاستوديو USB ".repeat(20));
    });
    await press(page, "ابدأ");
    await finishOpening(page);
    await expect(page.getByRole("meter")).toBeVisible();
    const mic = page.getByRole("combobox", { name: "الميكروفون" });
    await mic.selectOption("usb");
    const mute = page.locator(".record-button");
    const prompt = page.locator(".live-caption p").first();
    await expect(prompt).toHaveCSS("direction", "rtl");
    await check(page, "start");
    const before = await mute.boundingBox();
    expect(before?.height).toBeGreaterThanOrEqual(40);
    const camera = await page.locator(".camera-button").boundingBox();
    if (!before || !camera) throw new Error("Missing call controls");
    expect(camera.x + camera.width).toBeLessThan(before.x);
    const controls = await page.locator(".call-controls").boundingBox();
    if (!controls) throw new Error("Missing call controls");
    expect(Math.abs(controls.x + controls.width / 2 - (small ? 760 : 1136) / 2)).toBeLessThan(1);
    const title = await prompt.boundingBox();
    const stable = async (step: string) => {
      await check(page, step);
      await expect(mute).toBeInViewport({ ratio: 0.99 });
      expect.soft(await mute.boundingBox()).toEqual(before);
      expect.soft(await prompt.boundingBox()).toEqual(title);
    };
    await press(page, "إلغاء الكتم");
    await expect(page.getByRole("meter")).toBeVisible();
    await expect(page.getByText(/الصوت مشوّش/)).toBeInViewport({ ratio: 0.99 });
    await stable("listening");
    await page.evaluate(() => sessionStorage.removeItem("signal"));
    await page.clock.runFor(3400);
    await expect(page.getByText(/الصوت مشوّش/)).toHaveCount(0);
    await page.evaluate(() => sessionStorage.setItem("signal", "silent"));
    await expect(page.getByRole("button", { name: "متابعة التحدث" })).toHaveCount(0);
    await stable("silence");
    await page.evaluate(() => sessionStorage.setItem("micDenied", "yes"));
    await mic.selectOption("internal");
    await press(page, "إلغاء الكتم");
    await expect(page.getByRole("alert")).toBeVisible();
    await stable("failure");
    await page.evaluate(() => {
      sessionStorage.removeItem("micDenied");
      sessionStorage.setItem("signal", "clip");
    });
    await press(page, "إلغاء الكتم");
    await expect(page.getByRole("meter")).toBeVisible();
    await stable("resumed");
    await command(page, "quit");
    const quit = page.getByRole("dialog", { name: "هل تريد الخروج من لساني؟" });
    await expect(quit).toBeInViewport({ ratio: 0.99 });
    await check(page, "quit");
    await page.keyboard.press("Escape");
    await expect(quit).toHaveCount(0);
    await expect(mute).toHaveAccessibleName("إلغاء الكتم");
    await stable("cancelled");
    expect(await stored(page, "conversationReplies")).toBe("1");
    await press(page, "إلغاء الكتم");
    await page.evaluate(() => sessionStorage.setItem("finalReading", "نعم، نخليوها jeudi."));
    await signalReply(page);
    await expect(page.locator(".live-caption p").last()).toContainText("jeudi");
    await check(page, "reply");
    expect.soft(await mute.boundingBox()).toEqual(before);
    const hangup = page.getByRole("button", { name: "إنهاء المكالمة" });
    await expect(page.getByRole("button", { name: "إيقاف الرد" })).toHaveCount(0);
    await expect(hangup).toBeInViewport({ ratio: 0.99 });
    await hangup.click();
    const dialog = page.getByRole("dialog", { name: "هل تريد إنهاء المكالمة؟" });
    await expect(dialog.getByRole("button", { name: "إلغاء" })).toBeFocused();
    await check(page, "hang up");
    await dialog.getByRole("button", { name: "إنهاء المكالمة" }).click();
    await expect(page.getByRole("region", { name: "المحادثة حسب التوقيت" })).toBeVisible();
    expect(await stored(page, "conversationReplies")).toBe("2");
  });
}
test("Arabic practice shares only the selected preset after Start", async ({ page }) => {
  await rehearsal(page);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await page.getByRole("radio", { name: "طلب قهوة" }).check();
  expect(await stored(page, "sceneShared")).toBeNull();
  await press(page, "ابدأ");
  await finishOpening(page);
  await expect(page.getByRole("button", { name: "كتم الصوت", exact: true })).toBeVisible();
  await expect(page.getByRole("meter")).toBeVisible();
  await press(page, "كتم الصوت");
  await expect(page.getByRole("button", { name: "إلغاء الكتم" })).toBeEnabled();
  await expect(page.getByRole("meter")).toHaveCount(0);
  expect(JSON.parse((await stored(page, "sceneShared")) ?? "null")).toEqual({
    listener: "Barista",
    situation: "I’m at the café counter. I want to order a coffee and specify my preferences.",
  });
});
test("Arabic partner and microphone setup remain usable with larger type", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await rehearsal(page, { provider: "off" }, { micAccess: "prompt" });
  await check(page, "preview");
  await press(page, "ابدأ");
  await expect(page.getByRole("dialog", { name: "الاتصال بـ OpenAI" })).toBeVisible();
  await expect(page.getByRole("button", { name: "إلغاء" })).toBeFocused();
  await check(page, "connection");
  await press(page, "اتصل");
  await expect(page.getByRole("button", { name: "ابدأ" })).toBeEnabled();
  expect(await stored(page, "sceneShared")).toBeNull();
  await expect(page.getByText("GPT-Live 1.2", { exact: true })).toBeVisible();
  await check(page, "partner");
  await press(page, "ابدأ");
  await check(page, "permission");
  await press(page, "السماح باستخدام الميكروفون");
  await page.getByRole("combobox", { name: "الميكروفون" }).selectOption("usb");
  await check(page, "microphone");
  await press(page, "تم");
  await finishOpening(page);
  await expect(page.getByRole("button", { name: "كتم الصوت", exact: true })).toBeVisible();
  await expect(page.getByRole("meter")).toBeVisible();
  await check(page, "ready");
  await expect(page.getByRole("button", { name: "إعدادات المكالمة" })).toHaveCount(0);
  const input = page.getByRole("combobox", { name: "الميكروفون" });
  await expect(input).toHaveValue("usb");
  await input.selectOption("internal");
  await expect(page.getByRole("button", { name: "إلغاء الكتم" })).toBeEnabled();
  await check(page, "change");
});
test("Arabic playback keeps times in order through mixed-script replies", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await rehearsal(page);
  await page.evaluate(() =>
    sessionStorage.setItem("finalReading", "سأقدّم المشروع A-42 يوم الخميس. ".repeat(30)),
  );
  await press(page, "ابدأ");
  await finishOpening(page);
  await page.clock.runFor(3000);
  await signalReply(page);
  await expect(page.locator(".live-caption p").last()).toContainText("A-42");
  await hangUp(page, "ar");
  await expect(page.getByRole("region", { name: "المحادثة حسب التوقيت" })).toBeVisible();
  const seek = page.getByRole("slider");
  await expect(seek).toHaveCSS("direction", "ltr");
  await expect(page.locator(".timeline-controls time").first()).toHaveText("0:00");
  await check(page, "review");
  const track = await seek.boundingBox();
  await seek.press("ArrowRight");
  await expect(seek).toHaveValue("1000");
  await page.locator(".main-play").click();
  await expect.poll(async () => Number(await seek.inputValue())).toBeGreaterThan(1000);
  await check(page, "playing");
  expect.soft(await seek.boundingBox()).toEqual(track);
  await page.locator(".main-play").click();
  await expect(page.getByRole("button", { name: "تشغيل المحادثة" })).toBeEnabled();
  expect(await stored(page, "conversationReplies")).toBe("2");
});
