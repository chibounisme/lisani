import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import type { UsageRecord } from "../../src/usage/totals";
import { begin, hangUp, ready, reply } from "../support/conversation";
import { openDesktop, press } from "../support/desktop";
import { command, enlargeText, stored } from "../support/features";

test("a discarded Live call and old usage still show their own costs after a reload", async ({
  page,
}) => {
  await ready(page);
  await seed(page);
  await begin(page);
  await reply(page);
  await expect(page.getByRole("main")).not.toContainText(/\$|cost/i);
  await press(page, "Discard call");
  await press(page, "Discard");
  await press(page, "History");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
  await page.reload();
  await command(page, "usage");
  const totals = page.locator(".usage-summary > div");
  await expect(totals).toHaveText([
    "Estimated cost$0.054 (partial)",
    "Calls$0.05",
    "Earlier replies$0.004 (partial)",
  ]);
  await expect(page.locator(".usage-sessions h2 span")).toHaveText("2");
  await press(page, "Activity by model");
  const models = page.getByRole("table", { name: "By model" });
  await expect(models.getByRole("row")).toHaveCount(3);
  await expect(models.getByRole("row").nth(1)).toContainText("$0.05");
  await expect(models.getByRole("row").nth(2)).toContainText("$0.004");
  await expect(models.locator(".usage-share")).toHaveCount(0);
  await press(page, "Back to overview");
  const sessions = page.getByRole("region", { name: "By session" });
  await expect(sessions.locator(".library-open")).toHaveCount(2);
  await page.getByLabel("Filter by model").selectOption("gpt-live-1.2");
  await expect(models).toHaveCount(0);
  await expect(sessions.locator(".library-open")).toHaveCount(1);
  await sessions.locator(".library-open").click();
  await expect(page.locator(".usage-detail dd")).toHaveText(["$0.05", "1:00", "0:00", /^0:\d{2}$/]);
  await expect(page.getByRole("button", { name: "Open saved conversation" })).toHaveCount(0);
  const rows: UsageRecord[] = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("usage") ?? "[]"),
  );
  expect(rows.find((row) => row.kind === "live")?.durationMs).toBeGreaterThan(0);
  expect(rows.some((row) => row.kind === "review")).toBe(false);
  await press(page, "Back to overview");
  await press(page, "Activity by model");
  await expect(page.getByRole("table", { name: "By activity" }).getByRole("rowheader")).toHaveText([
    "Conversation",
  ]);
  await press(page, "Back to overview");
  await page.getByLabel("Filter by model").selectOption("gpt-realtime-2.1-mini");
  await expect(totals.first()).toContainText("$0.004");
  await sessions.locator(".library-open").click();
  await expect(
    page.getByRole("table", { name: "Session replies" }).getByRole("rowheader"),
  ).toHaveText(["Opening", "Answer 1"]);
  await page.getByText("Reported tokens", { exact: true }).first().click();
  await expect(page.getByText(/450 cached tokens/)).toBeVisible();
  await press(page, "OpenAI usage");
  expect(await stored(page, "providerPage")).toBe("openaiUsage");
});

test("a canceled review does not double charge a closed Live session", async ({ page }) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await page.evaluate(() => sessionStorage.setItem("reviewDelay", "0"));
  await hangUp(page);
  await expect.poll(() => stored(page, "reviewState")).toBe("waiting");
  await press(page, "Cancel review");
  await expect.poll(() => stored(page, "reviewState")).toBe("cancelled");
  await page.evaluate(() => window.dispatchEvent(new Event("review-continue")));
  await press(page, "Usage");
  await expect(page.locator(".usage-sessions h2 span")).toContainText("1");
  await expect(page.locator(".usage-spend dd")).toHaveText("$0.05 (partial)");
  await expect(page.getByText(/Some costs are unavailable/)).toBeVisible();
});

test("clearing usage keeps saved practices", async ({ page }) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await hangUp(page);
  await expect.poll(() => stored(page, "reviewState")).toBe("done");
  await press(page, "Usage");
  const model = page.getByRole("combobox", { name: "Filter by model" });
  await expect(page.locator(".usage-spend dd")).toHaveText("$0.0956");
  await page.getByRole("region", { name: "By session" }).locator(".library-open").click();
  const charges = page.getByRole("table", { name: "Session charges" });
  await expect(charges.getByRole("row").nth(1)).toContainText(/GPT-Live 1.2.*\$0.05/);
  await expect(charges.getByRole("row").nth(2)).toContainText(/GPT-6.3 Astra.*\$0.0456/);
  await press(page, "Back to overview");
  await model.selectOption("gpt-6.3-astra");
  await expect(page.locator(".usage-summary dd")).toHaveText(["$0.0456", "1", "3,700"]);
  await model.selectOption("");
  await expect(page.getByRole("table", { name: "By model" })).toHaveCount(0);
  const estimate = page.getByText(/interrupted requests/);
  await page.getByText("How costs are estimated").click();
  await expect(estimate).toBeVisible();
  await press(page, "Clear usage");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Clear usage" })).toBeFocused();
  await expect(page.locator(".usage-sessions h2 span")).toContainText("1");
  await press(page, "Clear usage");
  await press(page, "Delete usage");
  await expect(page.getByText("No activity yet")).toBeFocused();
  await expect(estimate).toHaveCount(0);
  await expect(page.getByRole("button", { name: "OpenAI usage" })).toBeVisible();
  await press(page, "History");
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("listitem")).toContainText("Ask your manager for more time");
  await press(page, "Usage");
  await expect(page.getByText("No activity yet")).toBeVisible();
});

async function seed(page: Page) {
  const recent = new Date();
  recent.setHours(12);
  const old = new Date(recent);
  old.setDate(old.getDate() - 42);
  const first: UsageRecord = {
    id: 1,
    sessionId: 1,
    model: "gpt-6-luna",
    kind: "test",
    createdMs: old.getTime(),
    costUsd: 0.000001,
    durationMs: 0,
    tokens: { input: 20, output: 4, cached: 0, audioInput: 0, audioOutput: 0 },
  };
  const second: UsageRecord = {
    ...first,
    id: 2,
    sessionId: 2,
    model: "gpt-realtime-2.1-mini",
    kind: "opening",
    createdMs: recent.getTime(),
    costUsd: 0.004,
    tokens: { input: 10250, output: 120, cached: 450, audioInput: 400, audioOutput: 30 },
  };
  const rows: UsageRecord[] = [
    first,
    second,
    { ...second, id: 3, kind: "answer", durationMs: 11500, costUsd: null, tokens: null },
  ];
  await page.evaluate((data) => localStorage.setItem("usage", JSON.stringify(data)), rows);
}

test("filtered estimates show missing data and support keyboard use offline in a small mirrored window", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await page.emulateMedia({ colorScheme: "dark", contrast: "more" });
  await openDesktop(page);
  await seed(page);
  await page.context().setOffline(true);
  await enlargeText(page);
  await page.evaluate(() => {
    document.documentElement.dir = "rtl";
  });
  const nav = page.getByRole("button", { name: "Usage", exact: true });
  await expect(nav).toHaveAttribute("aria-keyshortcuts", "Meta+4");
  await nav.press("Enter");
  await expect(page.getByText(/Cost and token totals cover 1 of 2 replies/)).toBeVisible();
  const range = page.getByRole("group", { name: "Date range" });
  const model = page.getByRole("combobox", { name: "Filter by model" });
  await expect(model).toBeInViewport({ ratio: 1 });
  const rangeEnd = await range.evaluate((el) => el.getBoundingClientRect().bottom);
  expect((await model.boundingBox())?.y).toBeGreaterThanOrEqual(rangeEnd);
  const cost = page.locator(".usage-spend dd");
  await expect(cost).toContainText("$0.004 (partial)");
  await page.getByRole("region", { name: "By session" }).locator(".library-open").click();
  await expect(page.getByRole("table", { name: "Session replies" })).toContainText("Unavailable");
  await page.keyboard.press("Escape");
  await page.getByRole("combobox", { name: "Chart metric" }).selectOption("tokens");
  const chart = page.getByRole("group", { name: "Tokens by day" });
  await expect(chart.getByRole("radio")).toHaveCount(7);
  await chart.getByRole("radio", { checked: true }).press("ArrowUp");
  await expect(chart.getByRole("radio").nth(5)).toBeChecked();
  await press(page, "30 days");
  await expect(page.getByRole("radio")).toHaveCount(30);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  expect(
    await page
      .locator("main, button, table, fieldset")
      .evaluateAll((elements) =>
        elements.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className),
      ),
  ).toEqual([]);
  await model.selectOption("gpt-6-luna");
  await expect(model).toBeVisible();
  await expect(page.getByText(/interrupted requests/)).toHaveCount(0);
  await press(page, "Show all usage");
  await expect(page.getByRole("group", { name: "Tokens by month" })).toBeVisible();
  await expect(page.getByRole("region", { name: "By session" })).toContainText("Voice test");
  await press(page, "Activity by model");
  await expect(page.getByRole("table", { name: "By model" })).toContainText("<$0.00001");
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("usage can retry a failed load or deletion and waits for a pending clear after navigation", async ({
  page,
}) => {
  await openDesktop(page);
  await seed(page);
  await page.evaluate(() => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = bridge.invoke.bind(bridge);
    let failClear = true;
    bridge.invoke = async (command: string, args: unknown) => {
      if (command === "list_usage" && !sessionStorage.getItem("storageReady"))
        throw "Usage storage unavailable.";
      if (command === "clear_usage") {
        if (failClear) {
          failClear = false;
          throw "Couldn’t clear usage.";
        }
        await new Promise<void>((resolve) =>
          window.addEventListener("finish-clear", () => resolve(), { once: true }),
        );
      }
      return invoke(command, args);
    };
  });
  await press(page, "Usage");
  await expect(page.getByRole("alert")).toHaveText("Usage storage unavailable.");
  await page.evaluate(() => sessionStorage.setItem("storageReady", "yes"));
  await press(page, "Try again");
  await press(page, "Clear usage");
  await press(page, "Delete usage");
  await expect(page.getByRole("alert")).toHaveText("Couldn’t clear usage.");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await press(page, "Delete usage");
  await command(page, "today");
  await press(page, "Usage");
  await expect(page.getByText("Loading usage…")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-clear")));
  await expect(page.getByText("No activity yet")).toBeVisible();
});
