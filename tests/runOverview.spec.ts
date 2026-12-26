import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { begin, hangUp, ready, reply } from "./conversation";
import { openDesktop, press } from "./desktop";
import { enlargeText } from "./features";

test("a conversation counts once, including the selected answer, without exposing a private scene", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await reply(page);
  await hangUp(page);
  await press(page, "Answers");
  await press(page, "Answer 1");
  await press(page, "Finish");
  await page.getByRole("combobox", { name: "Recordings" }).selectOption("one");
  await page.getByLabel("Transcript").check();
  await press(page, "Save");
  await press(page, "Progress");

  const overview = page.getByRole("region", { name: "Practice overview" });
  await expect(overview.locator("dd")).toHaveText(["1", "2", "0:34", "0:26"]);
  const run = page.getByRole("button", { name: /Saved practice/ });
  await expect(run).toContainText(/English · 2 answers.*0:34/);
  await expect(run).not.toContainText(/My manager|checkout|Thursday/i);
  await expect(run.getByLabel("Audio saved")).toBeVisible();
  await expect(run.getByLabel("Text saved")).toBeVisible();
  await expect(run.getByLabel("Scenario saved")).toHaveCount(0);
});

test("legacy, interrupted and damaged practices contribute only the measurements saved", async ({
  page,
}) => {
  await openDesktop(page, { damagedEntry: true });
  await page.evaluate(async () => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    for (const summary of [
      { exercise: "free", durationMs: 45000, speechMs: 30400, gaps: 2 },
      {
        exercise: "conversation-personal",
        language: "French",
        durationMs: 17000,
        signal: "interrupted",
      },
    ])
      await bridge.invoke("save_session", { request: { summary } });
  });
  await press(page, "Progress");
  const overview = page.getByRole("region", { name: "Practice overview" });
  await expect(overview.locator("dd")).toHaveText(["3", "1", "1:02", "0:30"]);
  await expect(overview).toContainText("2 of 3 saved practices. Speech was measured in 1 of 3.");
  const rows = page.locator(".history .list-row");
  await expect(rows).toHaveText([
    /French.*0:17/,
    /Voice recording.*1 answer.*0:45/,
    /Unreadable summary/,
  ]);
  await rows.nth(1).click();
  await press(page, "Delete");
  await press(page, "Delete practice");
  await expect(overview.locator("dd")).toHaveText(["2", "0", "0:17", "—"]);
  await expect(rows.last()).toBeFocused();
  await rows.first().click();
  await press(page, "Delete");
  await press(page, "Delete practice");
  await expect(overview.locator("dd")).toHaveText(["1", "0", "—", "—"]);
  await expect(overview).toContainText("No timing or speech measurements available.");
  await press(page, "Clear history");
  await press(page, "Delete all practices");
  await expect(overview).toHaveCount(0);
  await expect(page.getByText("No saved practices yet")).toBeVisible();
});

test("Arabic progress keeps the saved listener, digits and indicators readable at larger sizes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await page.emulateMedia({ colorScheme: "dark" });
  await ready(page);
  await enlargeText(page);
  // Older saved conversations can still have long, mixed-direction partner names.
  await page.evaluate(() => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = bridge.invoke.bind(bridge);
    bridge.invoke = async (command: string, args: unknown) => {
      const result = await invoke(command, args);
      if (command === "history" && result[0])
        result[0].listener = "A-42 مدير المشروع في قسم التصميم";
      return result;
    };
  });
  await begin(page);
  await reply(page);
  await hangUp(page);
  await press(page, "Finish");
  await page.getByLabel("Scenario and feedback").check();
  await page.getByRole("combobox", { name: "Recordings" }).selectOption("one");
  await page.getByLabel("Transcript").check();
  await press(page, "Save");
  await press(page, "Settings");
  await page.getByRole("combobox", { name: "App language" }).selectOption("ar");
  await press(page, "التقدّم");
  const overview = page.getByRole("region", { name: "ملخّص التدريبات" });
  await expect(overview.locator("dd")).toHaveText(["1", "1", "0:17", "0:13"]);
  const row = page.getByRole("button", { name: /تدريب محفوظ.*A-42/ });
  await expect(row).toContainText(/الإنجليزية · إجابة واحدة.*0:17/);
  await expect(row.getByLabel("الموقف محفوظ")).toBeVisible();
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(violations.map((issue) => issue.id)).toEqual([]);
  for (const size of [17, 28]) {
    await page.locator("html").evaluate((node, px) => {
      node.style.fontSize = `${px}px`;
    }, size);
    const overflow = await page
      .locator("main, .surface, dl, dt, dd, .list-row")
      .evaluateAll((nodes) => nodes.some((node) => node.scrollWidth > node.clientWidth + 1));
    expect(overflow).toBe(false);
  }
});
