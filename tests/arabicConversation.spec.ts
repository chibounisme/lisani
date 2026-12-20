import { expect, type Page, test } from "@playwright/test";
import { hangUp, openArabicRehearsal } from "./conversation";
import { type Options, openDesktop, press } from "./desktop";
import { command, enlargeText, stored } from "./features";

async function rehearsal(page: Page, partner: Record<string, unknown> = {}, options: Options = {}) {
  await page.addInitScript((partner) => {
    sessionStorage.setItem("openaiSaved", "yes");
    localStorage.setItem(
      "lisani.preferences.v1",
      JSON.stringify({
        appLanguage: "ar",
        captions: true,
        partner: { provider: "openai", ...partner },
      }),
    );
  }, partner);
  await openDesktop(page, { mac: true, ...options });
  if (page.viewportSize()?.width === 760) await enlargeText(page);
  await openArabicRehearsal(page);
  await expect(page.getByRole("button", { name: "ابدأ المحادثة" })).toBeEnabled();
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
    await rehearsal(page, { mode: "manual" });
    await page.evaluate(() => {
      sessionStorage.setItem("conversationText", "هل يناسبك يوم الخميس A-42؟ ".repeat(30));
      sessionStorage.setItem("signal", "clip");
      sessionStorage.setItem("deviceName", "ميكروفون الاستوديو USB — ".repeat(20));
    });
    await press(page, "ابدأ المحادثة");
    const mic = page.getByRole("combobox", { name: "الميكروفون" });
    await mic.selectOption("usb");
    const record = page.locator(".record-button");
    const prompt = page.locator(".focus h1");
    await expect(prompt).toHaveCSS("direction", "rtl");
    await check(page, "start");
    const before = await record.boundingBox();
    expect(before).toMatchObject({ width: 44, height: 44 });
    const camera = await page.locator(".camera-button").boundingBox();
    if (!before || !camera) throw new Error("Missing call controls");
    expect(camera.x + camera.width).toBeLessThan(before.x);
    expect((camera.x + camera.width + before.x) / 2).toBe((small ? 760 : 1136) / 2);
    const title = await prompt.boundingBox();
    const stable = async (step: string) => {
      await check(page, step);
      await expect(record).toBeInViewport({ ratio: 1 });
      expect.soft(await record.boundingBox()).toEqual(before);
      expect.soft(await prompt.boundingBox()).toEqual(title);
    };
    await press(page, "ابدأ التحدث");
    await expect(page.getByRole("timer", { name: "الوقت المتبقي" })).toHaveText(/[0-9]:[0-9]{2}/);
    await expect(page.getByRole("meter")).toBeVisible();
    await expect(page.getByText(/الصوت مرتفع/)).toBeInViewport({ ratio: 1 });
    await stable("captions");
    await page.evaluate(() => sessionStorage.removeItem("signal"));
    await expect(page.getByText(/الصوت مرتفع/)).toHaveCount(0);
    await page.evaluate(() => sessionStorage.setItem("signal", "silent"));
    await expect(page.getByRole("button", { name: "متابعة التحدث" })).toHaveCount(0);
    await stable("silence");
    await page.evaluate(() => sessionStorage.setItem("failSwitch", "yes"));
    await mic.selectOption("internal");
    await expect(page.getByRole("alert")).toBeVisible();
    await stable("failure");
    await page.evaluate(() => sessionStorage.setItem("signal", "clip"));
    await expect(page.getByText(/الصوت مرتفع/)).toBeVisible();
    await stable("warning");
    await command(page, "quit");
    const blocked = page.getByText("أكمل الخطوة الحالية قبل الخروج.");
    await expect(blocked).toBeInViewport({ ratio: 1 });
    await stable("busy");
    await page.keyboard.press("Escape");
    await expect(record).toHaveAccessibleName("ابدأ التحدث");
    await expect(blocked).toHaveCount(0);
    await stable("cancelled");
    expect(await stored(page, "conversationReplies")).toBe("1");
    await press(page, "ابدأ التحدث");
    await page.evaluate(() => sessionStorage.setItem("conversationDelay", "speech"));
    await press(page, "إرسال الرد");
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
test("Arabic scene review requires one person while the situation may mention others", async ({
  page,
}) => {
  await rehearsal(page);
  const listener = page.getByRole("textbox", { name: "المحاور", exact: true });
  const start = page.getByRole("button", { name: "ابدأ المحادثة" });
  const situation = "أريد مراجعة تقرير نور وسارة مع مدير الفريق.";
  await page.getByRole("textbox", { name: "ماذا تريد أن تقول؟" }).fill(situation);
  await listener.fill("نور وسارة");
  await expect(listener).toHaveCSS("direction", "rtl");
  await expect(page.getByRole("alert")).toContainText("شخصًا واحدًا");
  await expect(start).toBeDisabled();
  expect(await stored(page, "sceneShared")).toBeNull();
  await listener.fill("مدير الفريق");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await start.click();
  await expect(page.getByRole("button", { name: "كتم الميكروفون", exact: true })).toBeVisible();
  await expect(page.getByRole("meter")).toBeVisible();
  await press(page, "كتم الميكروفون");
  await expect(page.getByRole("button", { name: "إلغاء كتم الميكروفون" })).toBeEnabled();
  await expect(page.getByRole("meter")).toHaveCount(0);
  expect(JSON.parse((await stored(page, "sceneShared")) ?? "null")).toEqual({
    listener: "مدير الفريق",
    situation,
  });
});
test("Arabic partner and microphone setup remain usable with larger type", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await rehearsal(page, { provider: "off" }, { micAccess: "prompt" });
  const header = page.locator(".page-header");
  const position = await header.boundingBox();
  await check(page, "preview");
  await press(page, "إعداد محاور الذكاء الاصطناعي");
  await page.getByRole("switch", { name: "استخدام OpenAI" }).check();
  const model = page.getByText("GPT-Live 1.2", { exact: true });
  await expect(model).toBeVisible();
  await check(page, "partner");
  expect(await header.boundingBox()).toEqual(position);
  const modelPosition = await model.boundingBox();
  await page.getByText(/الصوت والتدريب/).click();
  await page.getByRole("combobox", { name: "لغة المحاور" }).selectOption("Arabic");
  await page.getByRole("combobox", { name: "تبادل الأدوار" }).selectOption("hold");
  await check(page, "hold");
  expect(await model.boundingBox()).toEqual(modelPosition);
  await press(page, "اختبار الصوت");
  await page.getByRole("button", { name: "إجراء اختبار مدفوع" }).scrollIntoViewIfNeeded();
  await check(page, "voice");
  await press(page, "إلغاء");
  await press(page, "تم");
  await expect(page.getByRole("button", { name: "ابدأ المحادثة" })).toBeFocused();
  await expect(page.getByRole("button", { name: "إعدادات OpenAI" })).toHaveCount(0);
  await expect(page.getByText(/يرسل التطبيق الموقف|الرسوم طوال الاتصال/)).toHaveCount(0);
  await press(page, "ابدأ المحادثة");
  await check(page, "permission");
  await press(page, "إلغاء");
  await expect(page.getByRole("button", { name: "ابدأ المحادثة" })).toBeFocused();
  await press(page, "ابدأ المحادثة");
  await press(page, "السماح باستخدام الميكروفون");
  await page.getByRole("combobox", { name: "الميكروفون" }).selectOption("usb");
  await check(page, "microphone");
  expect(await header.boundingBox()).toEqual(position);
  await expect(page.getByRole("button", { name: "إنهاء التدريب" })).toBeInViewport({ ratio: 1 });
  await press(page, "تم");
  await expect(page.getByRole("textbox", { name: "المحاور", exact: true })).toHaveValue(
    "My manager",
  );
  await press(page, "ابدأ المحادثة");
  await expect(page.getByRole("button", { name: "ابدأ التحدث" })).toBeVisible();
  await check(page, "ready");
  await press(page, "إعدادات OpenAI");
  await check(page, "change");
  await press(page, "إلغاء");
  await expect(page.getByRole("button", { name: "إعدادات OpenAI" })).toBeFocused();
});
test("Arabic playback keeps times in order and quitting can be cancelled", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await rehearsal(page, { openai: "gpt-live-1.2", mode: "manual" });
  await page.evaluate(() =>
    sessionStorage.setItem("finalReading", "سأقدّم المشروع A-42 يوم الخميس. ".repeat(30)),
  );
  await press(page, "ابدأ المحادثة");
  await press(page, "ابدأ التحدث");
  await press(page, "إرسال الرد");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  await hangUp(page, "ar");
  const seek = page.getByRole("slider", { name: "موضع التشغيل" });
  await expect(seek).toHaveCSS("direction", "ltr");
  await expect(page.locator(".player .time bdi")).toHaveText(["0:00", "0:17"]);
  await check(page, "review");
  await page.getByRole("button", { name: "إنهاء التدريب" }).scrollIntoViewIfNeeded();
  await expect
    .soft(page.getByRole("button", { name: "إنهاء التدريب" }))
    .toBeInViewport({ ratio: 1 });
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
