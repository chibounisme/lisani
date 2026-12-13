import { expect, type Page } from "@playwright/test";
import { type Options, openDesktop, press } from "./desktop";
import { mockVoices, us } from "./voices";

export async function ready(
  page: Page,
  partner: Record<string, unknown> = {},
  options: Options = {},
  english = true,
) {
  if (partner.openai === "gpt-6-luna") await mockVoices(page, [us]);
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
  await press(page, "Start practice");
  await expect(page.getByRole("button", { name: "Start conversation" })).toBeEnabled();
}

export async function begin(page: Page) {
  await press(page, "Start conversation");
  await expect(page.getByRole("heading", { name: "Does Tuesday work for you?" })).toBeVisible();
}
