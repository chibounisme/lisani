import { expect, type Page } from "@playwright/test";
import { type Options, openDesktop, press } from "./desktop";

const simulatedCalls = new WeakSet<Page>();
const trailingSpeechMs = 1_200;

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
  if (!options.realPeer) {
    await page.clock.install();
    simulatedCalls.add(page);
  }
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
  if (!simulatedCalls.has(page)) return;
  await page.locator(".spoken-line").waitFor();
  // The simulated peer sends its entire transcript in one event.
  await page.clock.fastForward(trailingSpeechMs);
}

export async function begin(page: Page) {
  await press(page, "Start");
  await finishOpening(page);
  await expect(page.getByRole("heading", { name: "Does Tuesday work for you?" })).toBeVisible();
}

export async function signalReply(page: Page) {
  await expect(page.getByRole("meter")).toBeVisible();
  return page.evaluate(() => {
    const starts = Number(sessionStorage.getItem("micStarts"));
    window.dispatchEvent(new Event("live-model-reply"));
    return starts;
  });
}

export async function reply(page: Page) {
  const unmute = page.getByRole("button", { name: /^(Unmute|إلغاء الكتم)$/ });
  if (await unmute.isVisible()) await unmute.click();
  const count = await signalReply(page);
  if (simulatedCalls.has(page)) await page.clock.fastForward(trailingSpeechMs);
  await expect
    .poll(() => page.evaluate(() => Number(sessionStorage.getItem("micStarts"))))
    .toBeGreaterThan(count);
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
  await finishOpening(page);
  await expect(page.getByRole("heading", { name: /Tuesday/ })).toBeVisible();
}

export async function review(page: Page, options: Options = {}) {
  await ready(page, {}, options);
  await begin(page);
  await reply(page);
  await hangUp(page);
  await expect(page.getByRole("heading", { name: "Review", exact: true })).toBeVisible();
}
