import { expect, type Page, test } from "@playwright/test";
import { review } from "../support/conversation";
import { openDesktop } from "../support/desktop";
import { command, enlargeText } from "../support/features";

async function centered(page: Page, selector: string, expanded: boolean) {
  const target = page.locator(`main ${selector}:visible`);
  await expect(target).toBeVisible();
  const result = await target.evaluate((element, open) => {
    const rail = document.querySelector(".sidebar")?.getBoundingClientRect();
    const pane = element.closest("main")?.getBoundingClientRect();
    if (!rail || !pane) throw new Error("Missing sidebar or page");
    const rtl = document.documentElement.dir === "rtl";
    const left = open && !rtl ? rail.right : 0;
    const right = open && rtl ? rail.left : innerWidth;
    const box = element.getBoundingClientRect();
    return {
      start: pane.left - left,
      end: pane.right - right,
      offset: (box.left + box.right - left - right) / 2,
    };
  }, expanded);
  for (const value of Object.values(result)) expect(value, selector).toBeCloseTo(0, 0);
}

test("the review player and transcript share the same center as the pane", async ({ page }) => {
  await review(page);
  for (const dir of ["ltr", "rtl"]) {
    await page.locator("html").evaluate((html, direction) => {
      html.setAttribute("dir", direction);
    }, dir);
    for (const expanded of [true, false]) {
      await centered(page, ".conversation-timeline", expanded);
      await centered(page, ".replay-bar", expanded);
      await command(page, "sidebar");
    }
  }
});

test("the wave tracks the sidebar throughout Start without a layout jump", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openDesktop(page);
  await command(page, "breath");
  await expect(page.locator(".breath-start")).toBeVisible();
  await page.evaluate(() => document.activeViewTransition?.finished);
  const positions = await page.locator(".shell").evaluate(async (shell) => {
    const start = shell.querySelector<HTMLButtonElement>(".breath-start");
    const wave = shell.querySelector(".breath-wave canvas");
    const main = shell.querySelector("main");
    if (!start || !wave || !main) throw new Error("Missing breathing guide");
    const bounds = () => {
      const pane = main.getBoundingClientRect();
      const box = wave.getBoundingClientRect();
      return { x: box.x + box.width / 2, center: pane.x + pane.width / 2, y: box.y };
    };
    const before = bounds();
    start.click();
    await new Promise(requestAnimationFrame);
    const [motion] = shell.getAnimations();
    if (!motion) throw new Error("Missing sidebar slide");
    motion.pause();
    await motion.ready;
    motion.currentTime = Number(motion.effect?.getTiming().duration) / 3;
    const during = bounds();
    motion.finish();
    return { before, during, after: bounds() };
  });
  expect(positions.during.x).toBeLessThan(positions.before.x);
  expect(positions.during.x).toBeGreaterThan(positions.after.x);
  for (const frame of Object.values(positions)) {
    expect(frame.x).toBeCloseTo(frame.center, 1);
    expect(frame.y).toBe(positions.before.y);
  }
});

for (const language of ["en", "ar"]) {
  test(`large ${language} appearance controls fit the remaining pane`, async ({ page }) => {
    await page.addInitScript((appLanguage) => {
      localStorage.setItem("lisani.preferences.v1", JSON.stringify({ appLanguage }));
    }, language);
    await openDesktop(page);
    await command(page, "settings");
    const group = page.locator(".preferences .segments");
    await expect(group).toBeVisible();
    await page.locator("html").evaluate((root) => {
      if (root instanceof HTMLElement) root.style.fontSize = "28px";
    });
    for (const width of [760, 901]) {
      await page.setViewportSize({ width, height: 580 });
      const labels = await group.locator("button").evaluateAll((buttons) =>
        buttons.map((button) => {
          const text = document.createRange();
          text.selectNodeContents(button);
          return text.getClientRects().length;
        }),
      );
      expect(labels).toEqual([1, 1, 1]);
      expect(
        await page.locator("main").evaluate((pane) => pane.scrollWidth <= pane.clientWidth + 1),
      ).toBe(true);
    }
  });

  test(`pages stay centered in the available pane in ${language}`, async ({ page }) => {
    await page.addInitScript((appLanguage) => {
      localStorage.setItem("lisani.preferences.v1", JSON.stringify({ appLanguage }));
    }, language);
    await openDesktop(page, { legacy: Array.from({ length: 24 }, () => ({ summary: null })) });
    await enlargeText(page);
    await page
      .locator("html")
      .evaluate((root) => root.style.setProperty("--sidebar-center-y", "28px"));
    for (const expanded of [true, false]) {
      if (!expanded) await command(page, "sidebar");
      for (const [route, selector] of [
        ["today", ".today"],
        ["breath", ".breath-wave"],
        ["progress", ".library-heading"],
        ["stats", ".library-heading"],
        ["usage", ".library-heading"],
        ["settings", ".preferences"],
        ["help", ".shortcuts"],
      ] as const) {
        await command(page, route === "help" ? "shortcuts" : route);
        await expect(page.locator(`main[data-page="${route}"]`)).toBeVisible();
        for (const size of [
          { width: 760, height: 580 },
          { width: 1600, height: 950 },
        ]) {
          await page.setViewportSize(size);
          await centered(page, selector, expanded);
          if (route === "help") await centered(page, ".about", expanded);
          if (route === "breath") {
            await centered(page, ".breath-choices", expanded);
            await expect(page.locator(".breath-choices")).toBeInViewport({ ratio: 1 });
          }
        }
      }
    }
  });
}
