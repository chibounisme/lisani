import { expect, type Page } from "@playwright/test";
import { type Options, openDesktop, press } from "./desktop";

export async function openRehearsal(page: Page) {
  await press(page, "Practice");
  await page.getByRole("radio", { name: "Ask your manager for more time" }).check();
}

async function openArabicRehearsal(page: Page) {
  await press(page, "التدريب");
  await page.getByRole("radio", { name: "طلب مهلة إضافية من مديرك" }).check();
}

export async function ready(
  page: Page,
  partner: Record<string, unknown> = {},
  options: Options = {},
  preferences: Record<string, unknown> = {},
) {
  if (!options.realPeer) await page.clock.install();
  const seed = await page.addInitScript(
    (settings) => {
      sessionStorage.setItem("openaiSaved", "yes");
      localStorage.setItem("lisani.preferences.v1", JSON.stringify(settings));
    },
    { ...preferences, partner: { provider: "openai", ...partner } },
  );
  await openDesktop(page, options);
  await seed.dispose();
  const arabic = preferences.appLanguage === "ar";
  await (arabic ? openArabicRehearsal(page) : openRehearsal(page));
  await expect(page.getByRole("button", { name: arabic ? "ابدأ" : "Start" })).toBeEnabled();
}

export async function finishOpening(page: Page) {
  await page.locator(".live-caption p").first().waitFor();
}

export async function begin(page: Page) {
  await press(page, "Start");
  await finishOpening(page);
  await expect(page.locator(".live-caption p").first()).toHaveText("Does Tuesday work for you?");
}

// Keep caption timestamps and the fixture's 20 ms audio packets on the same clock.
export async function beginTimedCall(page: Page, language: "en" | "ar" = "en") {
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await press(page, language === "ar" ? "ابدأ" : "Start");
  await expect
    .poll(async () => {
      await page.clock.runFor(1);
      return page.getByRole("meter").isVisible();
    })
    .toBe(true);
  await finishOpening(page);
}

export async function signalReply(page: Page) {
  await expect(page.getByRole("meter")).toBeVisible();
  return page.evaluate(() => {
    const replies = Number(sessionStorage.getItem("conversationReplies"));
    window.dispatchEvent(new Event("live-model-reply"));
    return replies;
  });
}

export async function reply(page: Page) {
  const unmute = page.getByRole("button", { name: /^(Unmute|إلغاء الكتم)$/ });
  if (await unmute.isVisible()) await unmute.click();
  const count = await signalReply(page);
  await expect
    .poll(() => page.evaluate(() => Number(sessionStorage.getItem("conversationReplies"))))
    .toBeGreaterThan(count);
  await expect(page.locator(".live-caption p").first()).toContainText("Thursday");
  await expect(page.getByRole("meter")).toBeVisible();
}

export async function hangUp(page: Page, language: "en" | "ar" = "en") {
  const name = language === "ar" ? "إنهاء المكالمة" : "End call";
  await press(page, name);
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

export async function review(page: Page, options: Options = {}) {
  await ready(page, {}, options);
  await begin(page);
  await reply(page);
  await hangUp(page);
  await expect(page.getByRole("region", { name: "Conversation timeline" })).toBeVisible();
}
