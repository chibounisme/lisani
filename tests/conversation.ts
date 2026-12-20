import { expect, type Page } from "@playwright/test";
import { type Options, openDesktop, press } from "./desktop";

export async function openRehearsal(page: Page) {
  await press(page, "Today");
  await page
    .getByRole("textbox", { name: "What do you want to say?" })
    .fill("Ask my manager for one more day.");
  await press(page, "Review scene");
  await page.getByRole("textbox", { name: "Conversation partner" }).fill("My manager");
}

export async function openArabicRehearsal(page: Page) {
  await press(page, "اليوم");
  await page
    .getByRole("textbox", { name: "ماذا تريد أن تقول؟" })
    .fill("Ask my manager for one more day.");
  await press(page, "مراجعة الموقف");
  await page.getByRole("textbox", { name: "المحاور", exact: true }).fill("My manager");
}

export async function ready(
  page: Page,
  partner: Record<string, unknown> = {},
  options: Options = {},
  captions = true,
) {
  await openDesktop(page, options);
  await page.evaluate(
    ({ partner, captions }) => {
      sessionStorage.setItem("openaiSaved", "yes");
      localStorage.setItem(
        "lisani.preferences.v1",
        JSON.stringify({ captions, partner: { provider: "openai", mode: "manual", ...partner } }),
      );
    },
    { partner, captions },
  );
  await page.reload();
  await openRehearsal(page);
  await expect(page.getByRole("button", { name: "Start conversation" })).toBeEnabled();
}

export async function begin(page: Page) {
  await press(page, "Start conversation");
  await expect(page.getByRole("heading", { name: "Does Tuesday work for you?" })).toBeVisible();
}

export async function reply(page: Page) {
  await press(page, "Start speaking");
  await press(page, "Send reply");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
}

export async function hangUp(page: Page, language: "en" | "ar" = "en") {
  const name = language === "ar" ? "إنهاء المكالمة" : "Hang up";
  await press(page, name);
  await page.getByRole("dialog").getByRole("button", { name, exact: true }).click();
}

export async function review(page: Page, options: Options = {}) {
  await ready(page, {}, options);
  await begin(page);
  await reply(page);
  await hangUp(page);
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
}
