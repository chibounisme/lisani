import { expect, type Page } from "@playwright/test";
import { type Options, openDesktop, press } from "./desktop";

export async function openPracticeCall(page: Page) {
  await press(page, "Practice");
  await page.getByRole("button", { name: /^Practice call/ }).click();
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
        JSON.stringify({ captions, partner: { provider: "openai", ...partner } }),
      );
    },
    { partner, captions },
  );
  await page.reload();
  await press(page, "Practice");
  await page.getByRole("button", { name: /Job interview/ }).click();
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

export async function review(page: Page, options: Options = {}) {
  await ready(page, {}, options);
  await begin(page);
  await reply(page);
  await press(page, "End conversation");
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
}
