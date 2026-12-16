import { expect, type Page, test } from "@playwright/test";
import { begin, ready, reply, review } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";

async function history(page: Page) {
  return page.evaluate(() => Reflect.get(window, "__TAURI_INTERNALS__").invoke("history", {}));
}

test("the summary excludes text, audio and marks unless expressly selected", async ({ page }) => {
  await review(page);
  await press(page, "Mark this moment");
  await press(page, "Finish");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/checkout is broken/)).toHaveCount(0);
  await expect(page.getByLabel(/Keep this recording/)).not.toBeChecked();
  await expect(page.getByLabel("Keep answer text")).not.toBeChecked();
  await press(page, "Save and finish");
  await expect(page.getByText("Saved to Progress.")).toBeVisible();
  const entries = await history(page);
  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({
    audioId: null,
    markMs: null,
    transcript: null,
    reflection: null,
    hasAudio: false,
    hasText: false,
  });
  expect(entries[0].summary).toMatchObject({
    exercise: "conversation-release",
    speechMs: 13200,
    durationMs: 17000,
    wpm: 42,
  });
  await press(page, "Progress");
  await page.getByRole("button", { name: /Ship or wait/ }).click();
  await expect(dialog).toContainText("Only the summary was saved.");
  await expect(dialog.getByRole("button", { name: "Play answer" })).toHaveCount(0);
  await page.getByText("Measurements", { exact: true }).click();
  await expect(dialog.getByText("13.2 s")).toBeVisible();
  await press(page, "Delete");
  await press(page, "Cancel");
  await expect(dialog).toContainText("Only the summary was saved.");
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
  await page.getByText("Rating and note").click();
  await page.getByLabel("My point came through clearly.").selectOption("3");
  await page.getByLabel("Private note").fill("Start with Thursday.");
  await press(page, "Save and finish");
  await press(page, "Progress");
  await page.getByRole("button", { name: /Ship or wait/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Start with Thursday.");
  await expect(dialog).toContainText("checkout is broken");
  await expect(dialog.getByText("Yes", { exact: true })).toBeVisible();
  await press(page, "Marked at 0:00");
  await expect(dialog.getByRole("button", { name: "Pause playback" })).toBeVisible();
});

test("answer-specific checkboxes, rating and note never transfer to a different turn", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await press(page, "Type a reply");
  await page.getByLabel("Your reply").fill("Ten would be best.");
  await press(page, "Send reply");
  await press(page, "End conversation");
  await press(page, "Answer 1");
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await press(page, "Finish");
  await page.getByLabel("Keep this recording").check();
  await page.getByLabel("Keep answer text").check();
  await page.getByText("Rating and note").click();
  await page.getByLabel("Private note").fill("Only for answer one.");
  await page.getByLabel("My point came through clearly.").selectOption("1");
  await page.getByLabel("Answer to keep").selectOption("1");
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
    summary: { followUp: true, durationMs: null, wpm: null },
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
  await expect(page.getByRole("button", { name: /Ship or wait/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Unreadable/ })).toHaveCount(0);
});
