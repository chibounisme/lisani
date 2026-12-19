import { expect, type Page } from "@playwright/test";
import { press } from "./desktop";

export async function enterKey(page: Page) {
  await page.locator('input[type="password"]').fill(`sk-proj-${"fiction".repeat(3)}`);
}

export async function connect(page: Page) {
  await enterKey(page);
  await press(page, "Continue");
}

export async function checkLogoGap(page: Page) {
  const gap = await page.locator(".app-logo").evaluate((logo) => {
    const title = document.querySelector("h1");
    return title && title.getBoundingClientRect().top - logo.getBoundingClientRect().bottom;
  });
  expect(gap).toBeGreaterThanOrEqual(16);
  await expect(page.locator(".app-logo")).toHaveCSS("view-transition-name", "none");
}
