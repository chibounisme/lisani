import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import type { UsageRecord } from "../src/usage/totals";
import { begin, ready, reply } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, enlargeText, stored } from "./features";

async function finish(page: Page) {
  await press(page, "Finish");
  await page.getByLabel("Save a summary on this device").uncheck();
  await press(page, "Finish without saving");
}

test("unsaved conversations retain usage across a model change and a reload without showing costs during practice", async ({
  page,
}) => {
  await ready(page);
  const midnight = await page.evaluate(() => new Date(2026, 1, 1).getTime());
  await page.clock.setFixedTime(midnight - 60_000);
  await begin(page);
  await reply(page);
  await expect(page.getByRole("main")).not.toContainText(/\$|cost/i);
  await press(page, "OpenAI settings");
  await page.getByLabel("Conversation model").selectOption("gpt-realtime-2.1");
  await press(page, "Start conversation");
  await reply(page);
  await page.clock.setFixedTime(midnight + 60_000);
  await press(page, "End conversation");
  await finish(page);
  await press(page, "Progress");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
  await page.reload();
  await command(page, "usage");
  const totals = page.getByRole("group", { name: "Chart metric" });
  await expect(totals.getByRole("button")).toHaveText([
    "Estimated cost$0.01",
    "Sessions2",
    "Replies5",
    "Tokens1,100",
  ]);
  const models = page.getByRole("table", { name: "By model" });
  await expect(models.getByRole("row")).toHaveCount(3);
  await expect(models.getByRole("row").nth(1)).toContainText("$0.006");
  await expect(models.getByRole("row").nth(2)).toContainText("$0.004");
  const sessions = page.getByRole("region", { name: "By session" });
  await expect(sessions.locator("summary")).toHaveCount(2);
  await sessions.locator("summary").first().click();
  await expect(
    sessions.getByRole("table", { name: "Session replies" }).getByRole("rowheader"),
  ).toHaveText(["Opening", "Answer 1", "Feedback"]);
  await expect(sessions.getByRole("cell", { name: "0:17" })).toBeVisible();
  await expect(sessions.getByText(/150 cached tokens/)).toBeVisible();
  await press(page, "This month");
  await expect(page.getByText("No sessions match these filters.")).toBeVisible();
  await press(page, "7 days");
  await page.getByLabel("Filter by model").selectOption("gpt-realtime-2.1-mini");
  await expect(models).toHaveCount(0);
  await expect(sessions.locator("summary")).toHaveCount(1);
  await expect(totals.getByRole("button").first()).toContainText("$0.004");
  await page.getByText("Activity and token details").click();
  await expect(page.getByRole("table", { name: "By activity" }).getByRole("rowheader")).toHaveText([
    "Opening",
    "Answer",
  ]);
  await expect(page.getByRole("definition").filter({ hasText: "0:17" })).toBeVisible();
  await press(page, "OpenAI usage");
  expect(await stored(page, "providerPage")).toBe("openaiUsage");
});

test("a canceled reply that arrives after closing never adds an estimate", async ({ page }) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await page.evaluate(() => sessionStorage.setItem("conversationDelay", "feedback"));
  await press(page, "End conversation");
  await press(page, "Stop waiting");
  await finish(page);
  await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
  await press(page, "Usage");
  await expect(page.getByRole("button", { name: /^Replies/ })).toContainText("2");
  await expect(page.getByRole("button", { name: /Estimated cost/ })).toContainText("$0.004");
});

test("voice tests count separately, and clearing usage keeps saved practices", async ({ page }) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await press(page, "End conversation");
  await press(page, "Finish");
  await press(page, "Save and finish");
  await press(page, "Settings");
  await press(page, "Conversation");
  await press(page, "Test voice");
  await press(page, "Run paid test");
  await expect(page.getByText(/Reply received in/)).toBeVisible();
  await press(page, "Close sample");
  await press(page, "Usage");
  await expect(page.getByRole("region", { name: "By session" })).toContainText("Voice test");
  await expect(page.getByRole("combobox", { name: "Filter by model" })).toHaveCount(0);
  await expect(page.getByRole("table", { name: "By model" })).toHaveCount(0);
  const estimate = page.getByText(/interrupted requests/);
  await expect(estimate).toBeVisible();
  await press(page, "Clear usage");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Clear usage" })).toBeFocused();
  await expect(page.getByRole("button", { name: /^Sessions/ })).toContainText("2");
  await press(page, "Clear usage");
  await press(page, "Delete usage");
  await expect(page.getByText("No usage yet")).toBeFocused();
  await expect(estimate).toHaveCount(0);
  await expect(page.getByRole("button", { name: "OpenAI usage" })).toBeVisible();
  await press(page, "Progress");
  await expect(page.getByText(/Job interview/)).toBeVisible();
  await press(page, "Usage");
  await expect(page.getByText("No usage yet")).toBeVisible();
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
  await openDesktop(page, { mac: false });
  await seed(page);
  await page.context().setOffline(true);
  await enlargeText(page);
  await page.evaluate(() => {
    document.documentElement.dir = "rtl";
  });
  const nav = page.getByRole("button", { name: "Usage", exact: true });
  await expect(nav).toHaveAttribute("aria-keyshortcuts", "Control+4");
  await nav.press("Enter");
  await expect(page.getByText(/Cost and token totals cover 1 of 2 replies/)).toBeVisible();
  const range = page.getByRole("group", { name: "Date range" });
  const model = page.getByRole("combobox", { name: "Filter by model" });
  await expect(model).toBeInViewport({ ratio: 1 });
  const rangeEnd = await range.evaluate((el) => el.getBoundingClientRect().bottom);
  expect((await model.boundingBox())?.y).toBeGreaterThanOrEqual(rangeEnd);
  const cost = page.getByRole("button", { name: /Estimated cost/ });
  await expect(cost).toContainText("$0.004 (partial)");
  await page.getByRole("region", { name: "By session" }).locator("summary").click();
  await expect(page.getByRole("table", { name: "Session replies" })).toContainText("Unavailable");
  await page.getByRole("button", { name: /^Tokens/ }).click();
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
  await press(page, "Today");
  await press(page, "Usage");
  await expect(page.getByText("Loading usage…")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-clear")));
  await expect(page.getByText("No usage yet")).toBeVisible();
});
