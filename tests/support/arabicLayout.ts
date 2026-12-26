import { expect, type Page } from "@playwright/test";
import { press } from "./desktop";
import { enlargeText } from "./features";

export async function checkWidth(page: Page) {
  const overflow = await page
    .locator("main, .surface, button, table, fieldset, .usage-chart")
    .evaluateAll((nodes) =>
      nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.className),
    );
  expect(overflow).toEqual([]);
}
export async function checkSizes(page: Page) {
  await page.setViewportSize({ width: 1136, height: 782 });
  await page.locator("html").evaluate((node) => node.style.removeProperty("font-size"));
  await checkWidth(page);
  await page.setViewportSize({ width: 760, height: 580 });
  await enlargeText(page);
  await checkWidth(page);
}
export async function useArabic(page: Page) {
  await press(page, "Settings");
  await page.getByRole("combobox", { name: "App language" }).selectOption("ar");
}
