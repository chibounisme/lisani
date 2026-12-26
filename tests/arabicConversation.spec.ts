import { expect, type Page, test } from "@playwright/test";
import { hangUp, openArabicRehearsal, reply, signalReply } from "./conversation";
import { type Options, openDesktop, press } from "./desktop";
import { command, enlargeText, stored } from "./features";

async function rehearsal(page: Page, partner: Record<string, unknown> = {}, options: Options = {}) {
  await page.addInitScript((partner) => {
    sessionStorage.setItem("openaiSaved", "yes");
    localStorage.setItem(
      "lisani.preferences.v1",
      JSON.stringify({
        appLanguage: "ar",
        partner: { provider: "openai", ...partner },
      }),
    );
  }, partner);
  await openDesktop(page, { mac: true, ...options });
  if (page.viewportSize()?.width === 760) await enlargeText(page);
  await openArabicRehearsal(page);
  await expect(page.getByRole("button", { name: "ابدأ" })).toBeEnabled();
}

async function check(page: Page, step: string) {
  await page.mouse.move(0, 0);
  const issues = await page
    .locator(
      "main, .session-content, .turn, .recorder, .surface, .setup-panel, .actions, .setting, .player, .focus h1, .live-words, .call-controls, dialog, fieldset, button, .signal-row",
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
      sessionStorage.setItem("deviceName", "ميكروفون الاستوديو USB — ".repeat(20));
    });
    await press(page, "ابدأ");
    await expect(page.getByRole("meter")).toBeVisible();
    const mic = page.getByRole("combobox", { name: "الميكروفون" });
    await mic.selectOption("usb");
    const mute = page.locator(".record-button");
    const prompt = page.locator(".focus h1");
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
      await expect(mute).toBeInViewport({ ratio: 1 });
      expect.soft(await mute.boundingBox()).toEqual(before);
      expect.soft(await prompt.boundingBox()).toEqual(title);
    };
    await press(page, "إلغاء الكتم");
    await expect(page.getByRole("meter")).toBeVisible();
    await expect(page.getByText(/الصوت مرتفع/)).toBeInViewport({ ratio: 1 });
    await stable("listening");
    await page.evaluate(() => sessionStorage.removeItem("signal"));
    await expect(page.getByText(/الصوت مرتفع/)).toHaveCount(0);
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
    await expect(page.getByText(/الصوت مرتفع/)).toBeVisible();
    await stable("warning");
    await command(page, "quit");
    const quit = page.getByRole("dialog", { name: "هل تريد الخروج من لساني؟" });
    await expect(quit).toBeInViewport({ ratio: 1 });
    await check(page, "quit");
    await page.keyboard.press("Escape");
    await expect(quit).toHaveCount(0);
    await expect(mute).toHaveAccessibleName("إلغاء الكتم");
    await stable("cancelled");
    expect(await stored(page, "conversationReplies")).toBe("1");
    await press(page, "إلغاء الكتم");
    await page.evaluate(() => sessionStorage.setItem("conversationDelay", "speech"));
    await signalReply(page);
    await expect(page.locator(".spoken-line")).toBeVisible();
    await check(page, "reply");
    expect.soft(await page.locator(".spoken-line").boundingBox()).toEqual(title);
    const hangup = page.getByRole("button", { name: "إنهاء المكالمة" });
    await expect(page.getByRole("button", { name: "إيقاف الرد" })).toHaveCount(0);
    await expect(hangup).toBeInViewport({ ratio: 1 });
    await hangup.click();
    const dialog = page.getByRole("dialog", { name: "هل تريد إنهاء المكالمة؟" });
    await expect(dialog.getByRole("button", { name: "إلغاء" })).toBeFocused();
    await check(page, "hang up");
    await dialog.getByRole("button", { name: "إنهاء المكالمة" }).click();
    await expect(page.getByRole("button", { name: "تشغيل الإجابة" })).toBeEnabled();
    expect(await stored(page, "conversationReplies")).toBe("2");
  });
}
test("Arabic practice shares only the selected preset after Start", async ({ page }) => {
  await rehearsal(page);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await page.getByRole("radio", { name: "طلب قهوة" }).check();
  expect(await stored(page, "sceneShared")).toBeNull();
  await press(page, "ابدأ");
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
test("Arabic playback keeps times in order and quitting can be cancelled", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await rehearsal(page);
  await page.evaluate(() =>
    sessionStorage.setItem("finalReading", "سأقدّم المشروع A-42 يوم الخميس. ".repeat(30)),
  );
  await press(page, "ابدأ");
  await reply(page);
  await hangUp(page, "ar");
  await press(page, "الإجابات");
  const seek = page.getByRole("slider", { name: "موضع التشغيل" });
  await expect(seek).toHaveCSS("direction", "ltr");
  await expect(page.locator(".player .time bdi")).toHaveText(["0:00", "0:17"]);
  await check(page, "review");
  await page.getByRole("button", { name: "حذف" }).scrollIntoViewIfNeeded();
  await expect.soft(page.getByRole("button", { name: "حذف" })).toBeInViewport({ ratio: 1 });
  await seek.scrollIntoViewIfNeeded();
  const track = await seek.boundingBox();
  await seek.press("ArrowRight");
  await expect(seek).toHaveValue("100");
  await press(page, "تشغيل الإجابة");
  await expect(seek).toHaveValue("600");
  await check(page, "playing");
  expect.soft(await seek.boundingBox()).toEqual(track);
  await press(page, "إيقاف التشغيل مؤقتًا");
  await command(page, "quit");
  await expect(page.getByRole("dialog")).toBeVisible();
  await check(page, "quit");
  await page.keyboard.press("Escape");
  await expect(seek).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("3");
});
