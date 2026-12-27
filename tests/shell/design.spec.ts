import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "../support/desktop";
import { enlargeText } from "../support/features";

async function heading(page: Page, name: string) {
  await press(page, name);
  const main = page.getByRole("main");
  const title = main.getByRole("heading", { level: 1, name });
  await expect(title).toBeInViewport({ ratio: 1 });
  const layout = await title.evaluate((element) => {
    const header = element.closest(".page,.library");
    const content = element.closest("main");
    if (!header || !content) throw new Error("Missing page header");
    const { left, right, top } = element.getBoundingClientRect();
    const { fontSize, fontWeight, color } = getComputedStyle(element);
    const { direction } = getComputedStyle(content);
    const { paddingLeft, paddingRight } = getComputedStyle(header);
    return {
      start: direction === "rtl" ? right : left,
      top,
      gutters:
        content.clientWidth -
        header.clientWidth +
        Number.parseFloat(paddingLeft) +
        Number.parseFloat(paddingRight),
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
  const history = await heading(page, "History");
  const row = await rowTitle(page, "Unreadable summary");
  expect(row.fontSize).toBeTruthy();
  expect.soft(await heading(page, "Stats")).toEqual(history);
  expect.soft(await heading(page, "Usage")).toEqual(history);
  const standard = await heading(page, "Settings");
  expect(history).toMatchObject({
    fontSize: standard.fontSize,
    fontWeight: standard.fontWeight,
    color: standard.color,
    top: standard.top,
  });
  expect(history.gutters).toBeLessThanOrEqual(standard.gutters + 1);
  if (page.viewportSize()?.width === 1136) expect(history.gutters).toBeLessThan(standard.gutters);
  return history;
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
  await expect(settings.getByRole("combobox", { name: "App language" })).toBeInViewport({
    ratio: 1,
  });
  const controls = settings.locator("select,button,input");
  expect(await controls.count()).toBeGreaterThan(0);
  for (const control of await controls.all()) {
    await control.scrollIntoViewIfNeeded();
    await expect(control).toBeInViewport({ ratio: 1 });
  }
  const disclosure = settings.getByText(/OpenAI bills/);
  await disclosure.scrollIntoViewIfNeeded();
  await expect(disclosure).toBeInViewport({ ratio: 1 });
  expect(await settings.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await press(page, "Practice");
  for (const name of ["Start", "Breathing"]) {
    await expect(page.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
  }
});

test("New practice in History, Stats and Usage uses the primary action and focuses the selected scenario", async ({
  page,
}) => {
  await openDesktop(page);
  const primary = () =>
    page
      .getByRole("main")
      .locator("button.primary:visible")
      .evaluate((action) => {
        const { backgroundColor, color, height, borderRadius } = getComputedStyle(action);
        return { backgroundColor, color, height, borderRadius };
      });
  const selected = page.getByRole("radio", { name: "Reschedule an appointment" });
  await selected.check();
  const reference = await primary();
  for (const name of ["History", "Stats", "Usage"]) {
    await press(page, name);
    await expect(page.getByRole("button", { name: "New practice" })).toBeVisible();
    expect(await primary()).toEqual(reference);
    await press(page, "New practice");
    await expect(selected).toBeFocused();
  }
});
