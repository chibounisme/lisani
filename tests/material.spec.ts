import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

test("Reduce Transparency switches off the glass without a reload", async ({ page }) => {
  await openDesktop(page, { mac: true });
  const opacity = () =>
    page.evaluate(() => {
      const root = document.documentElement;
      const style = getComputedStyle(document.body);
      return {
        background: style.backgroundColor,
        effect: getComputedStyle(root).getPropertyValue("--frost").trim(),
      };
    });
  const normal = await opacity();
  expect(normal.effect).toContain("blur");
  await page.locator("html").evaluate((root) => root.setAttribute("data-solid", ""));
  const solid = await opacity();
  expect(solid.effect).toBe("none");
  expect(solid.background).toMatch(/^rgb\(/);
  expect(solid.background).not.toEqual(normal.background);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(opacity).not.toEqual(solid);
  expect((await opacity()).effect).toBe("none");
  await page.locator("html").evaluate((root) => root.removeAttribute("data-solid"));
  await expect.poll(async () => (await opacity()).effect).toContain("blur");
});

test("the sidebar toggle stays under the pointer and keeps keyboard focus", async ({ page }) => {
  await openDesktop(page, { mac: true });
  const hide = page.getByRole("button", { name: "Hide sidebar" });
  const show = page.getByRole("button", { name: "Show sidebar" });
  for (const width of [1136, 760]) {
    await page.setViewportSize({ width, height: 580 });
    for (const dir of ["ltr", "rtl"]) {
      await page.locator("html").evaluate((root, value) => root.setAttribute("dir", value), dir);
      const start = await hide.boundingBox();
      await hide.press("Space");
      await expect(show).toBeVisible();
      expect(await show.boundingBox()).toEqual(start);
      await expect(show).toBeFocused();
      await expect(show).toHaveAttribute("aria-expanded", "false");
      await expect(page.getByRole("navigation")).toHaveCount(0);
      await show.press("Enter");
      await expect(hide).toBeFocused();
      await expect(hide).toHaveAttribute("aria-expanded", "true");
      await expect(page.getByRole("navigation")).toBeVisible();
    }
  }
});

test("the new rehearsal control clears the native title buttons with either sidebar state", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page, { mac: true });
  for (const dir of ["rtl", "ltr"]) {
    await page.locator("html").evaluate((root, value) => root.setAttribute("dir", value), dir);
    for (const label of ["Hide sidebar", "Show sidebar"]) {
      const newButton = page.getByRole("button", { name: "New rehearsal" });
      await expect(newButton).toBeVisible();
      for (const button of [newButton, page.getByRole("button", { name: label })]) {
        const box = await button.boundingBox();
        expect(box?.x).toBeGreaterThanOrEqual(92);
        expect(box?.height).toBeGreaterThanOrEqual(28);
        expect(box?.height).toBeLessThanOrEqual(34);
      }
      await press(page, label);
    }
  }
  await press(page, "Start practice");
  await expect(page.getByRole("banner")).toHaveText("");
});
