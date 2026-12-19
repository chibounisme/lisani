import { expect, type Page, test } from "@playwright/test";
import { begin, ready, reply, review } from "./conversation";
import { openDesktop, press } from "./desktop";
import { enlargeText, stored } from "./features";

async function history(page: Page) {
  return page.evaluate(() => Reflect.get(window, "__TAURI_INTERNALS__").invoke("history", {}));
}

test("the summary excludes text, audio and marks unless expressly selected", async ({ page }) => {
  await review(page);
  await press(page, "Mark this moment");
  await press(page, "Finish");
  const options = page.getByRole("group", { name: "Save options" });
  await expect(options).toBeVisible();
  await expect(options.getByText(/checkout is broken/)).toHaveCount(0);
  await expect(page.getByLabel(/Keep this recording/)).not.toBeChecked();
  await expect(page.getByLabel("Keep answer text")).not.toBeChecked();
  await press(page, "Save and finish");
  await expect(page.getByText("Saved to Progress.")).toBeVisible();
  const entries = await history(page);
  expect(entries).toHaveLength(1);
  expect(JSON.stringify(entries)).not.toMatch(/my manager|one more day/i);
  expect(entries[0]).toMatchObject({
    audioId: null,
    markMs: null,
    transcript: null,
    reflection: null,
    hasAudio: false,
    hasText: false,
  });
  expect(entries[0].summary).toMatchObject({
    exercise: "conversation-personal",
    speechMs: 13200,
    durationMs: 17000,
    wpm: 42,
  });
  await press(page, "Progress");
  await page.getByRole("button", { name: /Your rehearsal · AI conversation/ }).click();
  const entry = page.getByRole("region", { name: /Your rehearsal · AI conversation/ });
  await expect(entry).toContainText("Only the summary was saved.");
  await expect(entry.getByRole("button", { name: "Play answer" })).toHaveCount(0);
  await page.getByText("Measurements", { exact: true }).click();
  await expect(entry.getByText("13.2 s")).toBeVisible();
  await press(page, "Delete");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await press(page, "Cancel");
  await expect(page.getByRole("button", { name: "Delete" })).toBeFocused();
  await expect(entry.getByText("13.2 s")).toBeVisible();
  await press(page, "Delete");
  await press(page, "Delete practice");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
});

test("Finish without saving leaves no summary or content", async ({ page }) => {
  await review(page);
  await press(page, "Finish");
  await page.getByLabel(/Keep this recording/).check();
  await page.getByLabel("Save a summary on this device").uncheck();
  await press(page, "Finish without saving");
  await press(page, "Progress");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
  expect(await history(page)).toEqual([]);
});

test("choosing to keep a recording, a mark, text, and a note persists each", async ({ page }) => {
  await review(page);
  await press(page, "Mark this moment");
  await press(page, "Finish");
  await page.getByLabel(/Keep this recording/).check();
  await page.getByLabel("Keep answer text").check();
  await page.getByText("Your ratings and note").click();
  await page.getByLabel("My point came through clearly.").selectOption("3");
  await page.getByLabel("Private note").fill("Start with Thursday.");
  await press(page, "Save and finish");
  await press(page, "Progress");
  await page.getByRole("button", { name: /Your rehearsal · AI conversation/ }).click();
  const entry = page.getByRole("region", { name: /Your rehearsal · AI conversation/ });
  await expect(entry).toContainText("Start with Thursday.");
  await expect(entry).toContainText("checkout is broken");
  await expect(
    entry.getByRole("region", { name: "Your ratings" }).getByText("Yes", { exact: true }),
  ).toBeVisible();
  await press(page, "Marked at 0:00");
  await expect(entry.getByRole("button", { name: "Pause playback" })).toBeVisible();
});

test("answer-specific checkboxes, rating and note never transfer to a different turn", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await page.evaluate(() => sessionStorage.setItem("finalReading", "Ten would be best."));
  await reply(page);
  await press(page, "End conversation");
  await expect(page.getByText("Ten would be best.")).toBeVisible();
  await page.evaluate(() => sessionStorage.removeItem("finalReading"));
  await press(page, "Answer 1");
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await press(page, "Finish");
  await page.getByLabel("Keep this recording").check();
  await page.getByLabel("Keep answer text").check();
  await page.getByText("Your ratings and note").click();
  await page.getByLabel("Private note").fill("Only for answer one.");
  await page.getByLabel("My point came through clearly.").selectOption("1");
  await page.getByLabel("Answer to keep").selectOption("1");
  await expect(page.getByLabel("Keep this recording")).not.toBeChecked();
  await expect(page.getByLabel("Keep answer text")).not.toBeChecked();
  await expect(page.getByLabel("Private note")).toHaveValue("");
  await expect(page.getByLabel("My point came through clearly.")).toHaveValue("");
  await page.getByLabel("Private note").fill("Second answer.");
  await press(page, "Save and finish");
  await expect.poll(() => stored(page, "studio")).toBe("idle");
  const items = await history(page);
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({
    audioId: null,
    transcript: null,
    reflection: "Second answer.",
    summary: { followUp: true, durationMs: 17000, wpm: null },
  });
  expect(JSON.stringify(items)).not.toMatch(
    /Only for answer one|checkout is broken|Ten would be best/,
  );
});

test("an unreadable entry can be deleted without affecting the rest of history", async ({
  page,
}) => {
  await review(page, { damagedEntry: true });
  await press(page, "Finish");
  await press(page, "Save and finish");
  await press(page, "Progress");
  await page.getByRole("button", { name: /Unreadable summary/ }).click();
  await press(page, "Delete");
  await press(page, "Delete practice");
  await expect(
    page.getByRole("button", { name: /Your rehearsal · AI conversation/ }),
  ).toBeFocused();
  await expect(page.getByRole("button", { name: /Unreadable/ })).toHaveCount(0);
});

test("Escape cancels deletion first, then returns to the same scrolled practice", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  await enlargeText(page);
  await page.evaluate(async () => {
    document.documentElement.dir = "rtl";
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    for (let i = 0; i < 15; i++) {
      await bridge.invoke("save_session", { request: { summary: { exercise: "free" } } });
    }
  });
  await press(page, "Progress");
  const rows = page.getByRole("button", { name: /Voice recording/ });
  const scroll = () => page.getByRole("main").evaluate((el) => el.scrollTop);
  await rows.last().scrollIntoViewIfNeeded();
  const offset = await scroll();
  expect(offset).toBeGreaterThan(0);
  await rows.last().press("Enter");
  await expect(page.getByRole("heading", { name: "Voice recording" })).toBeFocused();
  expect(await scroll()).toBe(0);
  const entry = page.getByRole("region", { name: "Voice recording" });
  const back = page.getByRole("button", { name: "Back to Progress" });
  const remove = page.getByRole("button", { name: "Delete", exact: true });
  const bottom = await entry.evaluate((el) => el.getBoundingClientRect().bottom);
  expect((await back.boundingBox())?.y).toBeGreaterThanOrEqual(bottom);
  await expect(back).toBeInViewport({ ratio: 1 });
  await expect(remove).toBeInViewport({ ratio: 1 });
  await press(page, "Delete");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Delete" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(rows.last()).toBeFocused();
  expect(await scroll()).toBe(offset);
  await press(page, "Clear history");
  await expect(rows).toHaveCount(15);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Clear history" })).toBeFocused();
  expect(await history(page)).toHaveLength(15);
});

test("a delayed clear cannot leave stale practices after returning to Progress", async ({
  page,
}) => {
  await openDesktop(page, { damagedEntry: true });
  await page.evaluate(() => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = bridge.invoke.bind(bridge);
    bridge.invoke = async (command: string, args: unknown) => {
      if (command === "delete_history") {
        await new Promise<void>((resolve) =>
          window.addEventListener("finish-clear", () => resolve(), { once: true }),
        );
      }
      return invoke(command, args);
    };
  });
  await press(page, "Progress");
  await press(page, "Clear history");
  await press(page, "Delete all practices");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Delete all practices" })).toBeDisabled();
  await press(page, "Today");
  await press(page, "Progress");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-clear")));
  await expect(page.getByText("No saved practices yet")).toBeVisible();
  expect(await history(page)).toHaveLength(0);
});

test("a failed deletion keeps the saved practice and lets Escape cancel the retry", async ({
  page,
}) => {
  await openDesktop(page, { damagedEntry: true });
  await page.evaluate(() => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = bridge.invoke.bind(bridge);
    bridge.invoke = async (command: string, args: unknown) => {
      if (command === "delete_session") throw "Couldn’t delete this practice.";
      return invoke(command, args);
    };
  });
  await press(page, "Progress");
  await page.getByRole("button", { name: /Unreadable summary/ }).click();
  await press(page, "Delete");
  await press(page, "Delete practice");
  const confirmation = page.getByRole("region", { name: "Delete this practice?" });
  await expect(confirmation.getByRole("alert")).toContainText("Couldn’t delete");
  await expect(confirmation.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(confirmation).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete" })).toBeFocused();
  expect(await history(page)).toHaveLength(1);
});
