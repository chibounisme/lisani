import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { command } from "./features";

test("increased contrast keeps the keyboard ring on selected tabs and buttons", async ({
  page,
}) => {
  await page.emulateMedia({ contrast: "more" });
  await openDesktop(page, { mac: true });
  await press(page, "Settings");
  await press(page, "Providers");
  await page.keyboard.press("Tab");
  for (const name of ["Providers", "Saved keys"]) {
    const control = page.getByRole("button", { name, exact: true });
    await control.focus();
    await expect(control).toBeFocused();
    await expect(control).toHaveCSS("outline-width", "3px");
  }
});

test("the installed name reads right to left without changing the window direction", async ({
  page,
}) => {
  await openDesktop(page, { mac: true });
  await press(page, "Settings");
  await press(page, "About Lisani");
  const name = page.locator('bdi[lang="ar"]', { hasText: "لساني" });
  await expect(name).toBeVisible();
  await expect(name).toHaveCSS("direction", "rtl");
  await expect(page.locator("html")).toHaveCSS("direction", "ltr");
  await press(page, "Back to Settings");
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
});

for (const contrast of ["no-preference", "more"] as const) {
  test(`Reduce Transparency respects system settings with contrast set to ${contrast}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "light", contrast });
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
    const reduced =
      contrast === "more" ||
      (await page.evaluate(() => matchMedia("(prefers-reduced-transparency: reduce)").matches));
    const normal = await opacity();
    if (reduced) expect(normal.effect).toBe("none");
    else expect(normal.effect).toContain("blur");
    await page.locator("html").evaluate((root) => root.setAttribute("data-solid", ""));
    const solid = await opacity();
    expect(solid.effect).toBe("none");
    expect(solid.background).toMatch(/^rgb\(/);
    if (reduced) expect(solid.background).toEqual(normal.background);
    else expect(solid.background).not.toEqual(normal.background);
    await page.emulateMedia({ colorScheme: "dark", contrast });
    await expect.poll(opacity).not.toEqual(solid);
    expect((await opacity()).effect).toBe("none");
    await page.locator("html").evaluate((root) => root.removeAttribute("data-solid"));
    await expect.poll(async () => (await opacity()).effect).toEqual(normal.effect);
  });
}

test("the View menu hides and restores navigation with the title bar clear", async ({ page }) => {
  await openDesktop(page, { mac: true });
  for (const width of [1136, 760]) {
    await page.setViewportSize({ width, height: 580 });
    for (const dir of ["ltr", "rtl"]) {
      await page.locator("html").evaluate((root, value) => root.setAttribute("dir", value), dir);
      const nav = page.getByRole("navigation");
      await expect(page.getByRole("banner")).toHaveCount(0);
      const title = page.locator(".window-drag");
      await expect(title).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(title).toHaveCSS("height", "36px");
      await expect(title.getByRole("button")).toHaveCount(0);
      await expect(title).toHaveAttribute("data-tauri-drag-region", "");
      const today = nav.getByRole("button", { name: "Today" });
      expect((await today.boundingBox())?.y).toBeGreaterThan(44);
      await today.focus();
      await command(page, "sidebar");
      await expect(nav).toHaveCount(0);
      await expect(page.getByRole("main")).toBeFocused();
      await expect(title.getByRole("button")).toHaveCount(0);
      await command(page, "sidebar");
      await expect(today).toHaveAttribute("aria-current", "page");
    }
  }
});

test("page surfaces and centered headings follow Today in both appearances", async ({ page }) => {
  await openDesktop(page);
  const surface = () =>
    page
      .getByRole("main")
      .locator(".surface")
      .evaluate((element) => {
        const { backgroundColor, borderRadius, boxShadow } = getComputedStyle(element);
        const { x, width } = element.getBoundingClientRect();
        return { backgroundColor, borderRadius, boxShadow, x, width };
      });
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await press(page, "Today");
    const composer = await surface();
    const links = page.getByRole("navigation").getByRole("button");
    for (const name of await links.allTextContents()) {
      if (name === "Today") continue;
      await press(page, name);
      const heading = page.getByRole("heading", { name, exact: true });
      await expect(heading).toHaveCSS("text-align", "center");
      const center = await heading.evaluate((title) => {
        const { x, width } = title.getBoundingClientRect();
        return x + width / 2;
      });
      expect(center).toBeCloseTo(composer.x + composer.width / 2);
      expect(await surface(), name).toEqual(composer);
    }
  }
});
