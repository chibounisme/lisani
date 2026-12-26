import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { command, enlargeText, stored } from "./features";

async function prepare(page: Page) {
  await openDesktop(page, { mac: true, denied: true, speech: "unavailable" });
  const selected = page.getByRole("radio", { name: "Reschedule an appointment" });
  await selected.check();
  const launcher = page.getByRole("button", { name: "Breathing", exact: true });
  const guide = page.locator("main.breath");
  return { selected, launcher, guide };
}

test("breathing shares navigation until the timer starts and restores the scenario", async ({
  page,
}) => {
  const { selected, launcher, guide } = await prepare(page);
  await launcher.press("Enter");
  await expect(launcher).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("timer")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Breathing" })).toBeFocused();
  await press(page, "Start");
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(guide).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(launcher).toBeFocused();
  await expect(selected).toBeChecked();
  expect(await stored(page, "studio")).toBeNull();
});

test("breathing mirrors with the sidebar hidden and waits for Start", async ({ page }) => {
  await prepare(page);
  await press(page, "Hide sidebar");
  await page.evaluate(() => {
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ appLanguage: "ar" }));
    window.dispatchEvent(new StorageEvent("storage"));
  });
  await command(page, "breath");
  await expect(page.getByRole("heading", { name: "التنفّس" })).toBeVisible();
  await expect(page.getByRole("button", { name: "ابدأ" })).toBeEnabled();
  await expect(page.getByRole("timer")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("radio").nth(1)).toBeChecked();
  await expect(page.getByRole("navigation")).toHaveCount(0);
});

test("large text stays in the window and Stop returns to the chosen pace", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  const { guide, selected } = await prepare(page);
  await enlargeText(page);
  await press(page, "Breathing");
  await press(page, "5s");
  await press(page, "Start");
  await expect(guide).toBeVisible();
  expect(await guide.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await press(page, "Stop");
  await expect(page.getByRole("button", { name: "5s", pressed: true })).toBeVisible();
  await press(page, "Practice");
  await expect(selected).toBeChecked();
});

test("Escape returns focus from setup without starting a recording", async ({ page }) => {
  const { launcher, selected } = await prepare(page);
  await launcher.press("Enter");
  await page.keyboard.press("Escape");
  await expect(launcher).toBeFocused();
  await expect(selected).toBeChecked();
  expect(await stored(page, "micStarts")).toBeNull();
});

test("changing themes keeps the same breathing controls and changes ring colours", async ({
  page,
}) => {
  await prepare(page);
  await press(page, "Breathing");
  const ring = page.locator(".breath-wave");
  const tone = () => ring.evaluate((el) => getComputedStyle(el).getPropertyValue("--sky"));
  const before = await tone();
  const box = await ring.boundingBox();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(tone).not.toBe(before);
  expect(await ring.boundingBox()).toEqual(box);
});

test("stopping with the sidebar collapsed leaves it collapsed", async ({ page }) => {
  const { selected } = await prepare(page);
  await command(page, "sidebar");
  await command(page, "breath");
  await press(page, "Start");
  await press(page, "Stop");
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await press(page, "Show sidebar");
  await press(page, "Practice");
  await expect(selected).toBeChecked();
});

test("large-text cues and controls stay readable in both themes", async ({ page }) => {
  const time = Date.now();
  await page.clock.install({ time });
  await openDesktop(page, { mac: true });
  await enlargeText(page);
  await press(page, "Breathing");
  await page.evaluate(() => {
    document.documentElement.dir = "rtl";
  });
  await page.setViewportSize({ width: 760, height: 580 });
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, contrast: "more" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", colorScheme);
    await expect(page.getByText("1 minute", { exact: true })).toHaveCSS("direction", "ltr");
    await expect(page.getByRole("button", { name: "Start" })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Breathing", exact: true })).toBeInViewport({
      ratio: 1,
    });
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(
      violations.flatMap((issue) => issue.nodes.map((node) => [issue.id, node.target])),
    ).toEqual([]);
  }
  await page.clock.pauseAt(time + 30_000);
  await press(page, "Start");
  await page.clock.fastForward(4_000);
  await expect(page.getByRole("button", { name: "Pause" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeInViewport({
    ratio: 1,
  });
  await expect(page.getByRole("timer", { name: "Time remaining" })).toHaveCSS("direction", "ltr");
});
