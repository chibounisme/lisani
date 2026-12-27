import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "../support/desktop";
import { command } from "../support/features";

async function seed(page: Page) {
  await page.evaluate(() => {
    const rows = Array.from({ length: 16 }, (_, i) => ({
      id: i + 1,
      sessionId: 1,
      createdMs: Date.now() - (16 - i) * 60000,
      kind: "review",
      model: "gpt-6-luna",
      durationMs: 0,
      costUsd: 0.001,
      tokens: { input: 400, output: 120, cached: 60, audioInput: 0, audioOutput: 0 },
    }));
    localStorage.setItem("usage", JSON.stringify(rows));
  });
  await press(page, "Usage");
  await expect(page.locator(".usage-spend dd")).toHaveText("$0.016");
}

test("an open breakdown rolls over at local midnight without empty averages or a stale detail", async ({
  page,
}) => {
  const midnight = new Date(2026, 10, 1).getTime();
  await page.clock.install({ time: midnight - 30000 });
  await openDesktop(page);
  await page.clock.pauseAt(midnight - 2000);
  await seed(page);
  await press(page, "This month");
  await press(page, "Activity by model");
  await expect(page.getByRole("table", { name: "By model" })).toBeVisible();
  await page.clock.runFor(2001);
  await expect(page.getByText("No sessions match these filters.")).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("NaN");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await press(page, "Show all usage");
  await expect(page.getByRole("button", { name: "All time", pressed: true })).toBeFocused();
  await expect(page.locator(".usage-spend dd")).toHaveText("$0.016");
  await expect(page.locator(".usage-detail")).toHaveCount(0);
});

test("Help leaves focus and scroll on the selected request breakdown", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  await seed(page);
  await page.locator(".usage-sessions .library-open").click();
  const tokens = page.locator(".usage-tokens summary");
  await tokens.click();
  await tokens.focus();
  const scroll = () => page.locator(".usage").evaluate((e) => e.scrollTop);
  const top = await scroll();
  expect(top).toBeGreaterThan(0);
  await command(page, "shortcuts");
  await expect(page.getByRole("heading", { name: "Help" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tokens).toBeFocused();
  await expect(tokens).toBeInViewport();
  expect(await scroll()).toBe(top);
});

test("clicking a bar scopes the list and model details to those charges, then Escape clears the date", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 11, 27, 14, 16));
  await openDesktop(page);
  await page.evaluate(() => {
    const live = {
      id: 1,
      sessionId: 1,
      createdMs: Date.now() - 86400000,
      model: "gpt-live-1.2",
      kind: "live",
      durationMs: 5000,
      activeMs: 60000,
      tokens: null,
      costUsd: 0.05,
    };
    const review = {
      id: 2,
      sessionId: 1,
      createdMs: Date.now(),
      model: "gpt-6.3-astra",
      kind: "review",
      durationMs: 0,
      costUsd: 0.031,
      tokens: { input: 6250, output: 150, cached: 0, audioInput: 0, audioOutput: 0 },
    };
    const second = { ...live, id: 3, sessionId: 3, costUsd: 0.1 };
    localStorage.setItem("usage", JSON.stringify([second, review, live]));
  });
  await press(page, "Usage");
  const list = page.locator(".usage-sessions .library-open");
  const bars = page.locator(".usage-bars label");
  await expect(list).toHaveCount(2);
  await bars.last().click();
  await expect(list).toHaveCount(1);
  await expect(list).toContainText("$0.031");
  await expect(list).not.toContainText("GPT-Live");
  await press(page, "Activity by model");
  const models = page.getByRole("table", { name: "By model" });
  await expect(models.getByRole("rowheader")).toHaveText(["GPT-6.3 Astra"]);
  await expect(models).toContainText("$0.031");
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(1);
  await list.click();
  await expect(page.locator(".usage-detail")).toContainText("Estimated subtotal");
  await page.keyboard.press("Escape");
  await bars.nth(5).click();
  await expect(list).toHaveCount(2);
  await expect(page.locator(".usage-sessions")).not.toContainText("Astra");
  await bars.first().click();
  await expect(page.getByText("No sessions match these filters.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Activity by model" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(2);
  await expect(page.locator(".usage-sessions")).toContainText("Astra");
  await expect(page.locator(".usage-spend dd")).toHaveText("$0.181");
});
