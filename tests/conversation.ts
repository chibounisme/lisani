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
  captions = true,
) {
  const seed = await page.addInitScript(
    ({ partner, captions }) => {
      sessionStorage.setItem("openaiSaved", "yes");
      localStorage.setItem(
        "lisani.preferences.v1",
        JSON.stringify({ captions, partner: { provider: "openai", mode: "manual", ...partner } }),
      );
    },
    { partner, captions },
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

export async function reply(page: Page) {
  await press(page, "Record");
  await press(page, "Send");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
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

export async function review(page: Page, options: Options = {}) {
  await ready(page, {}, options);
  await begin(page);
  await reply(page);
  await hangUp(page);
  await expect(page.getByRole("heading", { name: "Review", exact: true })).toBeVisible();
}
