import { expect, type Page, test } from "@playwright/test";
import type { UsageRecord } from "../../src/usage/totals";
import { useArabic } from "../support/arabicLayout";
import { begin, hangUp, ready, reply } from "../support/conversation";
import { press } from "../support/desktop";
import { list, requests, set, settle } from "../support/sessions";

async function reviewed(page: Page) {
  await ready(page);
  await begin(page);
  await reply(page);
  await hangUp(page);
  await settle(page);
}

test("a reviewer filter keeps its source conversation and the exact place in the session list", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await reviewed(page);
  await page.evaluate(() => {
    const rows: UsageRecord[] = JSON.parse(localStorage.getItem("usage") ?? "[]");
    const review = rows.find((row) => row.kind === "review");
    if (!review) throw new Error("Expected review");
    for (let id = 100; id < 110; id++) rows.push({ ...review, id, sessionId: id, costUsd: 0.01 });
    localStorage.setItem("usage", JSON.stringify(rows));
  });
  await press(page, "Usage");
  await press(page, "30 days");
  const models = page.getByRole("combobox", { name: "Filter by model" });
  await models.selectOption("gpt-6.3-astra");
  const chart = page.getByRole("combobox", { name: "Chart metric" });
  await chart.selectOption("tokens");
  const entries = page.locator(".usage-sessions .library-open");
  await expect(entries).toHaveCount(8);
  await press(page, "Show more sessions");
  await expect(entries).toHaveCount(11);
  await expect(entries.nth(8)).toBeFocused();
  const last = entries.last();
  await expect(last).toContainText("$0.0456");
  await last.evaluate((node) => node.scrollIntoView({ block: "center" }));
  const offset = () => page.locator(".usage").evaluate((node) => node.scrollTop);
  const top = await offset();
  expect(top).toBeGreaterThan(0);
  await last.press("Enter");
  await expect(page.getByRole("button", { name: "Back to overview" })).toBeFocused();
  await expect(page.locator(".usage-detail")).toContainText("Estimated subtotal");
  await expect(page.locator(".usage-detail")).not.toContainText("GPT-Live");
  const open = page.getByRole("button", { name: "Open saved conversation" });
  await open.press("Enter");
  await expect(page.locator(".conversation-timeline")).toContainText("Does Tuesday work for you?");
  await press(page, "Back to usage");
  await expect(open).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(last).toBeFocused();
  await expect(entries).toHaveCount(11);
  await expect(models).toHaveValue("gpt-6.3-astra");
  await expect(chart).toHaveValue("tokens");
  await expect(page.getByRole("button", { name: "30 days", pressed: true })).toBeVisible();
  expect(await offset()).toBe(top);
  expect(await requests(page)).toHaveLength(1);
});

test("deleting a linked conversation leaves its charges without a dead link", async ({ page }) => {
  await reviewed(page);
  await press(page, "Usage");
  await page.locator(".usage-sessions .library-open").click();
  await press(page, "Open saved conversation");
  await press(page, "Call details");
  await press(page, "Delete call");
  await page.getByRole("dialog").getByRole("button", { name: "Delete call" }).click();
  await expect.poll(() => list(page)).toEqual([]);
  await expect(page.locator(".usage-detail")).toContainText("$0.0956");
  await expect(page.getByRole("button", { name: "Open saved conversation" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Back to overview" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".usage-spend dd")).toHaveText("$0.0956");
});

test("Arabic Usage restores the right charge after a failed review load", async ({ page }) => {
  await reviewed(page);
  await page.reload();
  await useArabic(page);
  await press(page, "الاستخدام");
  await page.locator(".usage-sessions .library-open").click();
  const link = page.getByRole("button", { name: "فتح المحادثة المحفوظة" });
  await set(page, "archiveFailure", "archive_open");
  await link.click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("button", { name: "العودة إلى الاستخدام" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(link).toBeFocused();
  await set(page, "archiveFailure", "");
  await link.click();
  await expect(page.locator(".conversation-timeline")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(link).toBeFocused();
});

test("an unavailable refresh never opens stale links or resets a review-only selection", async ({
  page,
}) => {
  await reviewed(page);
  await press(page, "Usage");
  await press(page, "30 days");
  const models = page.getByRole("combobox", { name: "Filter by model" });
  await models.selectOption("gpt-6.3-astra");
  await page.locator(".usage-sessions .library-open").click();
  const link = page.getByRole("button", { name: "Open saved conversation" });
  await link.click();
  await page.evaluate(() => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = bridge.invoke.bind(bridge);
    let once = true;
    bridge.invoke = async (command: string, args: unknown) => {
      if (command === "list_usage" && once) {
        once = false;
        throw "Usage storage unavailable.";
      }
      return invoke(command, args);
    };
  });
  await press(page, "Back to usage");
  await expect(page.getByRole("alert")).toHaveText("Usage storage unavailable.");
  await expect(link).toBeDisabled();
  await expect(page.locator(".usage-detail")).toContainText("$0.0456");
  await press(page, "Try again");
  await expect(link).toBeEnabled();
  await expect(page.getByRole("button", { name: "Back to overview" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(models).toHaveValue("gpt-6.3-astra");
  await expect(page.getByRole("button", { name: "30 days", pressed: true })).toBeVisible();
});
