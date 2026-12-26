import { expect, type Page } from "@playwright/test";
import { type Options, openDesktop, press } from "./desktop";

export async function openRehearsal(page: Page) {
  await press(page, "Practice");
  await page.getByRole("radio", { name: "Ask your manager for more time" }).check();
}

export async function openArabicRehearsal(page: Page) {
  await press(page, "التدريب");
  await page.getByRole("radio", { name: "طلب مهلة إضافية من مديرك" }).check();
}

export async function ready(
  page: Page,
  partner: Record<string, unknown> = {},
  options: Options = {},
  preferences: Record<string, unknown> = {},
) {
  const seed = await page.addInitScript(
    (settings) => {
      sessionStorage.setItem("openaiSaved", "yes");
      localStorage.setItem("lisani.preferences.v1", JSON.stringify(settings));
    },
    { ...preferences, partner: { provider: "openai", ...partner } },
  );
  await openDesktop(page, options);
  await seed.dispose();
  await openRehearsal(page);
  await expect(page.getByRole("button", { name: "Start" })).toBeEnabled();
}

export async function begin(page: Page) {
  await press(page, "Start");
  await expect(page.getByRole("heading", { name: "Does Tuesday work for you?" })).toBeVisible();
}

export async function signalReply(page: Page) {
  await expect(page.getByRole("meter")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("live-model-reply")));
}

export async function reply(page: Page) {
  const unmute = page.getByRole("button", { name: /^(Unmute|إلغاء الكتم)$/ });
  if (await unmute.isVisible()) await unmute.click();
  await expect(page.getByRole("meter")).toBeVisible();
  const starts = () => page.evaluate(() => Number(sessionStorage.getItem("micStarts")));
  const count = await starts();
  await signalReply(page);
  await expect.poll(starts).toBeGreaterThan(count);
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  await expect(page.getByRole("meter")).toBeVisible();
}

export async function hangUp(page: Page, language: "en" | "ar" = "en") {
  const name = language === "ar" ? "إنهاء المكالمة" : "End call";
  await press(page, name);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const feedback = dialog.getByRole("button", {
    name: language === "ar" ? "الحصول على ملاحظات" : "Get feedback",
    exact: true,
  });
  await ((await feedback.isVisible())
    ? feedback
    : dialog.getByRole("button", { name, exact: true })
  ).click();
}

export async function retryWithoutFeedback(page: Page) {
  await press(page, "End call");
  await press(page, "Skip feedback");
  await press(page, "Try again");
  await expect(page.getByRole("heading", { name: /Tuesday/ })).toBeVisible();
}

export async function review(page: Page, options: Options = {}) {
  await ready(page, {}, options);
  await begin(page);
  await reply(page);
  await hangUp(page);
  await expect(page.getByRole("heading", { name: "Review", exact: true })).toBeVisible();
}
