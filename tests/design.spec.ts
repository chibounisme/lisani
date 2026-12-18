import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

async function heading(page: Page, name: string) {
  await press(page, name);
  const main = page.getByRole("main");
  const title = main.getByRole("heading", { level: 1, name });
  await expect(title).toBeInViewport({ ratio: 1 });
  const layout = await title.evaluate((element) => {
    const header = element.closest("header");
    const content = element.closest("main");
    if (!header || !content) throw new Error("Missing page header");
    const { left, right, top } = element.getBoundingClientRect();
    const { direction, fontSize, fontWeight, color } = getComputedStyle(element);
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
  const practice = await heading(page, "Practice");
  const row = await rowTitle(page, "Practice call");
  expect.soft(await heading(page, "Progress")).toEqual(practice);
  expect.soft(await rowTitle(page, "Unreadable summary")).toEqual(row);
  const saved = page.getByRole("button", { name: /Unreadable summary/ });
  await saved.click();
  await expect(page.getByRole("heading", { name: "Unreadable summary" })).toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await press(page, "Back to Progress");
  await expect(saved).toBeFocused();
  expect.soft(await heading(page, "Settings")).toEqual(practice);
  return practice;
}

test("sidebar pages keep headings aligned and list titles consistent as appearance changes", async ({
  page,
}) => {
  await openDesktop(page, { damagedEntry: true });
  await press(page, "Settings");
  await press(page, "Theme");
  await press(page, "Light");
  const normal = await checkPages(page);

  await press(page, "Theme");
  await press(page, "Dark");
  await page.getByRole("switch", { name: "Larger text" }).check();
  const large = await checkPages(page);
  expect(large.fontSize).toBeGreaterThan(normal.fontSize);
  expect(large.color).not.toBe(normal.color);

  await page.setViewportSize({ width: 760, height: 580 });
  await page.locator("html").evaluate((root) => root.setAttribute("dir", "rtl"));
  await checkPages(page);
  await expect(page.getByRole("button", { name: "About Lisani" })).toBeInViewport({ ratio: 1 });
  await press(page, "Practice");
  for (const name of ["New rehearsal", "Quick breath"]) {
    const button = page.getByRole("button", { name });
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport({ ratio: 1 });
  }
});

test("New rehearsal keeps its icon legible on empty Progress", async ({ page }) => {
  await openDesktop(page);
  const arrow = () =>
    page
      .getByRole("button", { name: "New rehearsal" })
      .locator("svg")
      .evaluate((icon) => {
        const { color, width, height } = getComputedStyle(icon);
        return { color, width, height };
      });
  await press(page, "Practice");
  const reference = await arrow();
  await press(page, "Progress");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
  expect(await arrow()).toEqual(reference);
});
