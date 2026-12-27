import { expect, test } from "@playwright/test";
import { openDesktop, press } from "../support/desktop";
import { command } from "../support/features";

test("increased contrast keeps the keyboard ring on selected appearance and provider buttons", async ({
  page,
}) => {
  await page.emulateMedia({ contrast: "more" });
  await openDesktop(page);
  await press(page, "Settings");
  await page.keyboard.press("Tab");
  for (const name of ["System", "Connect", "Saved keys"]) {
    const control = page.getByRole("button", { name, exact: true });
    await control.focus();
    await expect(control).toBeFocused();
    await expect(control).toHaveCSS("outline-width", "3px");
  }
});

test("Help localizes the app name and keeps version numbers left to right", async ({ page }) => {
  await openDesktop(page);
  await press(page, "Settings");
  await press(page, "Help");
  await press(page, "About Lisani");
  const name = page.getByRole("heading", { name: "Lisani", exact: true });
  await expect(name).toHaveCSS("direction", "ltr");
  await press(page, "Back to Settings");
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  await page.getByRole("combobox", { name: "App language" }).selectOption("ar");
  await command(page, "about");
  await expect(page.getByRole("heading", { name: "لساني", exact: true })).toHaveCSS(
    "direction",
    "rtl",
  );
  await expect(page.locator(".about bdi")).toHaveCSS("direction", "ltr");
  await expect(page.locator("html")).toHaveCSS("direction", "rtl");
});

for (const contrast of ["no-preference", "more"] as const) {
  test(`Reduce Transparency respects system settings with contrast set to ${contrast}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "light", contrast });
    await openDesktop(page);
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
  await openDesktop(page);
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
      const today = nav.getByRole("button", { name: "Practice" });
      expect((await today.boundingBox())?.y).toBeGreaterThan(44);
      await today.focus();
      await command(page, "sidebar");
      await expect(nav).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Show sidebar" })).toBeFocused();
      await expect(title.getByRole("button")).toHaveCount(0);
      await command(page, "sidebar");
      await expect(today).toHaveAttribute("aria-current", "page");
    }
  }
});

test("page surfaces and heading alignment stay consistent in both appearances", async ({
  page,
}) => {
  await openDesktop(page);
  const main = page.getByRole("main");
  const surface = () =>
    main
      .locator(".surface")
      .first()
      .evaluate((element) => {
        const { backgroundColor, borderRadius, borderColor } = getComputedStyle(element);
        return { backgroundColor, borderRadius, borderColor };
      });
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await press(page, "Practice");
    const composer = await surface();
    const center = async () =>
      main.getByRole("heading", { level: 1 }).evaluate((title) => {
        const { x, width } = title.getBoundingClientRect();
        return x + width / 2;
      });
    const practice = await main.boundingBox();
    if (!practice) throw new Error("Missing Practice");
    expect(await center()).toBeCloseTo(practice.x + practice.width / 2, 1);
    await press(page, "Breathing");
    expect(await center()).toBeCloseTo(await page.evaluate(() => innerWidth / 2), 1);
    await expect(main.locator(".surface")).toHaveCount(0);
    const starts = new Map<string, number>();
    for (const name of ["History", "Stats", "Usage", "Settings", "Help"]) {
      await press(page, name);
      const heading = main.getByRole("heading", { name, exact: true });
      await expect(heading).toHaveCSS("text-align", "start");
      const x = await heading.evaluate((title) => title.getBoundingClientRect().x);
      const layout = ["History", "Stats", "Usage"].includes(name) ? "wide" : "standard";
      const start = starts.get(layout) ?? x;
      starts.set(layout, start);
      expect(x).toBeCloseTo(start);
      if (name === "Settings" || name === "Help") expect(await surface(), name).toEqual(composer);
    }
    expect(starts.get("wide")).toBeLessThan(starts.get("standard") ?? 0);
  }
});
