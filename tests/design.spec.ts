import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { enlargeText } from "./features";

async function heading(page: Page, name: string) {
  await press(page, name);
  const main = page.getByRole("main");
  const title = main.getByRole("heading", { level: 1, name });
  await expect(title).toBeInViewport({ ratio: 1 });
  const layout = await title.evaluate((element) => {
    const header = element.closest(".page");
    const content = element.closest("main");
    if (!header || !content) throw new Error("Missing page header");
    const { left, right, top } = element.getBoundingClientRect();
    const { fontSize, fontWeight, color } = getComputedStyle(element);
    const { direction } = getComputedStyle(content);
    return {
      start: direction === "rtl" ? right : left,
      top,
      gutters: content.clientWidth - header.clientWidth,
      fontSize: Number.parseFloat(fontSize),
      fontWeight,
      color,
      overflow: content.scrollWidth > content.clientWidth + 1,
    };
  });
  expect(layout.overflow, name).toBe(false);
  return layout;
}

function rowTitle(page: Page, text: string) {
  return page
    .getByRole("main")
    .getByText(text, { exact: true })
    .evaluate((label) => {
      const { color, fontSize, fontWeight, lineHeight } = getComputedStyle(label);
      return { color, fontSize, fontWeight, lineHeight };
    });
}

async function checkPages(page: Page) {
  const previous = await heading(page, "Progress");
  const row = await rowTitle(page, "Unreadable summary");
  expect(row.fontSize).toBeTruthy();
  expect.soft(await heading(page, "Usage")).toEqual(previous);
  expect.soft(await heading(page, "Settings")).toEqual(previous);
  return previous;
}

test("sidebar pages keep headings aligned and list titles consistent as appearance changes", async ({
  page,
}) => {
  await openDesktop(page, { damagedEntry: true });
  await press(page, "Settings");
  await press(page, "Light");
  const normal = await checkPages(page);
  const settings = page.getByRole("main").locator(".settings");
  await expect(settings).toBeInViewport({ ratio: 1 });

  await press(page, "Dark");
  await enlargeText(page);
  const large = await checkPages(page);
  expect(large.fontSize).toBeGreaterThan(normal.fontSize);
  expect(large.color).not.toBe(normal.color);

  await page.setViewportSize({ width: 760, height: 580 });
  await page.locator("html").evaluate((root) => root.setAttribute("dir", "rtl"));
  await checkPages(page);
  await expect(settings).toBeInViewport({ ratio: 1 });
  await press(page, "Practice");
  for (const name of ["Start", "Breathing"]) {
    await expect(page.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
  }
});

test("New practice on empty Progress uses the primary action and focuses a scenario", async ({
  page,
}) => {
  await openDesktop(page);
  const primary = () =>
    page
      .getByRole("main")
      .locator("button.primary")
      .evaluate((action) => {
        const { backgroundColor, color, height, borderRadius } = getComputedStyle(action);
        return { backgroundColor, color, height, borderRadius };
      });
  const first = page.getByRole("radio").first();
  await first.check();
  const reference = await primary();
  await press(page, "Progress");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
  expect(await primary()).toEqual(reference);
  await press(page, "New practice");
  await expect(first).toBeFocused();
});
