import { expect, type Page } from "@playwright/test";
import { type Options, openDesktop, press } from "./desktop";

import { stored } from "./features";

export async function options(page: Page) {
  await press(page, "Settings");
  await press(page, "Dictation settings");
}

export async function enable(page: Page, config: Options = { mac: true }, review = false) {
  await openDesktop(page, config);
  await options(page);
  await page.getByRole("switch", { name: "Enable dictation" }).check();
  if (review) await page.getByRole("switch", { name: "Review my delivery" }).check();
  await press(page, "Today");
}

export async function recording(page: Page) {
  await expect(page.locator(".shell[inert]")).toHaveCount(1);
  await expect.poll(() => stored(page, "frame")).toBe("recording");
  await expect(page.locator(".live-words, .dictation-result")).toHaveCount(0);
}
