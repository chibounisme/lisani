import { expect, type Page } from "@playwright/test";
import { type Options, openDesktop, press } from "./desktop";

export async function ready(
  page: Page,
  partner: Record<string, unknown> = {},
  options: Options = {},
  english = true,
) {
  await openDesktop(page, options);
  await page.evaluate(
    ({ partner, english }) => {
      sessionStorage.setItem("openaiSaved", "yes");
      localStorage.setItem(
        "lisani.preferences.v1",
        JSON.stringify({ english, partner: { provider: "openai", ...partner } }),
      );
    },
    { partner, english },
  );
  await page.reload();
  await press(page, "Practice");
  await page.getByRole("button", { name: /Ship or wait/ }).click();
  await expect(page.getByRole("button", { name: "Start conversation" })).toBeEnabled();
}

export async function begin(page: Page) {
  await press(page, "Start conversation");
  await expect(page.getByRole("heading", { name: "Does Tuesday work for you?" })).toBeVisible();
}

export async function reply(page: Page) {
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
}

export async function review(page: Page, options: Options = {}, coaching = false, english = true) {
  await ready(page, {}, options, english);
  if (coaching) {
    await press(page, "End practice");
    await press(page, "Settings");
    await press(page, "Coaching");
    await page.getByRole("switch", { name: "Use OpenAI" }).check();
    await press(page, "Practice");
    await page.getByRole("button", { name: /Ship or wait/ }).click();
  }
  await begin(page);
  await reply(page);
  await press(page, "End conversation");
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
}
