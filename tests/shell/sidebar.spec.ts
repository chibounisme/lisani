import { expect, test } from "@playwright/test";
import { openDesktop, press } from "../support/desktop";
import { command } from "../support/features";

test("first run uses the whole window before the sidebar exists", async ({ page }) => {
  await openDesktop(page, { firstRun: true });
  await expect(page.locator(".waves")).toBeVisible();
  for (const dir of ["ltr", "rtl"]) {
    await page.locator("html").evaluate((root, direction) => {
      root.setAttribute("dir", direction);
      root.removeAttribute("data-mac");
    }, dir);
    expect(await page.locator(".waves").boundingBox()).toMatchObject({
      x: 0,
      width: page.viewportSize()?.width,
    });
    expect((await page.getByRole("main").boundingBox())?.y).toBe(0);
  }
});

test("closing Help after collapsing its opener returns focus to the page", async ({ page }) => {
  await openDesktop(page);
  await press(page, "Help");
  await command(page, "sidebar");
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("main")).toHaveAttribute("data-page", "today");
  await expect(page.getByRole("main")).toBeFocused();
});

test("menu and keyboard toggles keep focus, scroll and the same button with reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openDesktop(page, {
    legacy: Array.from({ length: 24 }, (_, id) => ({
      id: id + 1,
      summary: null,
      hasText: false,
      hasAudio: false,
    })),
  });
  await press(page, "History");
  const history = page.locator(".library:visible");
  await expect(history.locator(".library-open")).toHaveCount(24);
  await history.evaluate((node) => {
    node.scrollTop = 240;
  });
  const toggle = page.locator(".sidebar-toggle");
  const original = await toggle.elementHandle();
  await expect(toggle).toHaveAttribute("aria-controls", "sidebar");
  await expect(toggle).toHaveAttribute("aria-keyshortcuts", "Control+Meta+S");
  await page.locator(".nav-progress").focus();
  await command(page, "sidebar");
  await expect(toggle).toHaveAccessibleName("Show sidebar");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.locator("#sidebar")).toHaveAttribute("inert", "");
  await page.locator(".nav-progress").evaluate((node: HTMLElement) => node.focus());
  await expect(toggle).toBeFocused();
  expect(await page.locator(".shell").evaluate((node) => node.getAnimations().length)).toBe(0);
  expect(await page.locator("main").evaluate((node) => node.getBoundingClientRect().width)).toBe(
    page.viewportSize()?.width,
  );
  await toggle.press("Space");
  await expect(toggle).toHaveAccessibleName("Hide sidebar");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("navigation")).toBeVisible();
  await expect(toggle).toBeFocused();
  expect(await toggle.evaluate((node, first) => node === first, original)).toBe(true);
  await expect(history).toHaveJSProperty("scrollTop", 240);
  await page.keyboard.press("Alt+Tab");
  await expect(page.locator(".nav-today")).toBeFocused();
});

for (const platform of ["mac", "windows", "linux"] as const) {
  test(`the ${platform} sidebar toggle holds its place in both directions`, async ({ page }) => {
    await openDesktop(page, { platform });
    const mac = platform === "mac";
    const toggle = page.locator(".sidebar-toggle");
    await expect(toggle).toHaveAttribute(
      "aria-keyshortcuts",
      mac ? "Control+Meta+S" : "Control+Shift+S",
    );
    for (const dir of ["ltr", "rtl"]) {
      await page.locator("html").evaluate((root, value) => root.setAttribute("dir", value), dir);
      for (const width of [1136, 620]) {
        await page.setViewportSize({ width, height: 580 });
        const x = mac ? 80 : dir === "ltr" ? 12 : width - 44;
        for (const expanded of [true, false]) {
          await expect(toggle).toHaveAttribute("aria-expanded", String(expanded));
          expect(await toggle.boundingBox()).toEqual({ x, y: 2, width: 32, height: 32 });
          const draggable = await page.evaluate(() =>
            document.elementFromPoint(144, 18)?.matches(".window-drag[data-tauri-drag-region]"),
          );
          expect(draggable).toBe(mac);
          await toggle.click();
        }
      }
    }
  });
}

test("the sidebar shortcut preserves the cursor inside an unfinished practice", async ({
  page,
}) => {
  await openDesktop(page);
  await press(page, "Use my own situation");
  const goal = page.getByRole("textbox").last();
  await goal.fill("Ask for time");
  await goal.press("ArrowLeft");
  await command(page, "sidebar");
  await expect(goal).toBeFocused();
  await command(page, "sidebar");
  await expect(goal).toBeFocused();
  await goal.press("Backspace");
  await expect(goal).toHaveValue("Ask for tie");
});

test("native Mac measurements move the button and its hit target together", async ({ page }) => {
  await openDesktop(page);
  const toggle = page.locator(".sidebar-toggle");
  await page.locator("html").evaluate((root) => {
    root.style.setProperty("--sidebar-center-x", "104px");
    root.style.setProperty("--sidebar-center-y", "20px");
  });
  for (const expanded of [true, false]) {
    await expect(toggle).toHaveAttribute("aria-expanded", String(expanded));
    expect(await toggle.boundingBox()).toEqual({ x: 88, y: 4, width: 32, height: 32 });
    expect(await page.locator(".window-drag").first().boundingBox()).toMatchObject({ height: 40 });
    await page.mouse.click(104, 20);
  }
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
});

for (const dir of ["ltr", "rtl"]) {
  test(`the ${dir} sidebar reverses in place without resizing its buttons or fading Practice`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await openDesktop(page);
    await page.locator("html").evaluate((root, value) => root.setAttribute("dir", value), dir);
    const result = await page.locator(".shell").evaluate(async (shell) => {
      const toggle = shell.querySelector<HTMLButtonElement>(".sidebar-toggle");
      const main = shell.querySelector("main");
      const sidebar = shell.querySelector("aside");
      const button = shell.querySelector(".nav-today");
      const waves = shell.querySelector(".waves");
      if (!toggle || !main || !sidebar || !button || !waves) throw new Error("Missing shell");
      const frame = () => {
        const content = main.getBoundingClientRect();
        const panel = sidebar.getBoundingClientRect();
        const bounds = button.getBoundingClientRect();
        return {
          content: content.width,
          edge: shell.matches(":dir(rtl)")
            ? panel.left - content.right
            : panel.right - content.left,
          width: panel.width,
          button: [bounds.width, bounds.height, bounds.y],
          toggle: toggle.getBoundingClientRect().toJSON(),
          waves: waves.getBoundingClientRect().width,
          faded: !!document.activeViewTransition,
        };
      };
      // Seek the actual CSS transition so the reversal is independent of the frame rate.
      const change = async () => {
        toggle.click();
        await new Promise(requestAnimationFrame);
        const [animation] = shell.getAnimations();
        if (!animation) throw new Error("Missing sidebar transition");
        animation.pause();
        await animation.ready;
        return animation;
      };
      const open = frame();
      const closing = await change();
      const duration = Number(closing.effect?.getTiming().duration);
      closing.currentTime = duration / 3;
      const midway = frame();
      const opening = await change();
      opening.currentTime = 0;
      const reversed = frame();
      opening.finish();
      const restored = frame();
      const collapse = await change();
      collapse.finish();
      const closed = frame();
      return { open, duration, midway, reversed, restored, closed };
    });
    const { open, duration, midway, reversed, restored, closed } = result;
    expect(duration).toBeGreaterThanOrEqual(220);
    expect(duration).toBeLessThanOrEqual(260);
    expect(midway.content).toBeGreaterThan(open.content);
    expect(midway.content).toBeLessThan(closed.content);
    expect(reversed.content).toBeCloseTo(midway.content, 0);
    expect(restored.content).toBe(open.content);
    expect(closed.content).toBe(page.viewportSize()?.width);
    for (const frame of [open, midway, reversed, restored, closed]) {
      expect(frame.width).toBe(open.width);
      expect(frame.button).toEqual(open.button);
      expect(frame.toggle).toEqual(open.toggle);
      expect(frame.waves).toBeCloseTo(frame.content, 0);
      expect(frame.edge).toBeCloseTo(0, 0);
      expect(frame.faded).toBe(false);
    }
  });
}
