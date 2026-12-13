import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

async function practice(page: Page) {
  for (const name of [
    "Start practice",
    "Start speaking",
    "Done speaking",
    "Ask a follow-up",
    "Start speaking",
    "Done speaking",
    "Answer",
    "Mark this moment",
    "Finish",
  ])
    await press(page, name);
}
test("the speaker can discard a session or save only a summary", async ({ page }) => {
  await openDesktop(page);
  await practice(page);
  await page.getByLabel("Save a summary on this device").uncheck();
  await press(page, "Finish without saving");
  await press(page, "Progress");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
  await press(page, "Today");
  await practice(page);
  const sheet = page.getByRole("dialog", { name: "Finish practice" });
  await expect(sheet.getByText(/In your next meeting|checkout is broken/)).toHaveCount(0);
  await expect(page.getByLabel(/Keep this recording/)).not.toBeChecked();
  await expect(page.getByLabel("Keep the text of this answer")).not.toBeChecked();
  await press(page, "Save and finish");
  await press(page, "Progress");
  await expect(page.getByText(/In your next meeting|Detected speech/)).toHaveCount(0);
  await expect(page.getByText(/Last three answers/)).toHaveCount(0);
  await page.getByRole("button", { name: /Ship or wait\?/ }).click();
  await expect(page.getByText("Only the summary was saved.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Play answer" })).toHaveCount(0);
  await expect(page.getByText("Your ratings")).toHaveCount(0);
  await expect(page.getByText("13.2 s")).toBeHidden();
  await page.getByText("Measurements", { exact: true }).click();
  await expect(page.getByText("13.2 s")).toBeVisible();
  await expect(page.getByText("42 wpm")).toBeVisible();
  await press(page, "Delete");
  await press(page, "Cancel");
  await expect(page.getByText("Only the summary was saved.")).toBeVisible();
  await press(page, "Delete");
  await press(page, "Delete practice");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
});

test("a delayed clipping result survives a summary without keeping the recording", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await page.emulateMedia({ colorScheme: "dark" });
  await openDesktop(page, { delayed: "clipping" });
  await press(page, "Settings");
  await page.getByRole("switch", { name: "Larger text" }).check();
  for (const name of ["Today", "Start practice", "Start speaking", "Done speaking", "Finish"])
    await press(page, name);
  await expect(page.getByLabel("Take to keep")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save and finish" })).toBeDisabled();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await expect(page.getByRole("dialog").getByRole("status")).toContainText(
    "reached the microphone limit",
  );
  await press(page, "Save and finish");
  await press(page, "Progress");
  await expect(page.getByText(/Try lowering the input level/)).toHaveCount(0);
  await page.getByRole("button", { name: /Ship or wait\?/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/reached the microphone limit/)).toBeVisible();
  await expect(dialog.getByText("Speech", { exact: true })).toHaveCount(0);
  await expect(dialog.getByText("Only the summary was saved.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Play answer" })).toHaveCount(0);
});

test("three matching openings show the measures they share without a transcript", async ({
  page,
}) => {
  await openDesktop(page, { model: "missing" });
  for (let i = 0; i < 3; i++) {
    for (const name of [
      "Start practice",
      "Start speaking",
      "Done speaking",
      "Finish",
      "Save and finish",
    ])
      await press(page, name);
  }
  await press(page, "Progress");
  await expect(page.getByRole("table")).toHaveCount(0);
  await press(page, "Compare answers");
  await expect(page.getByText("Ship or wait? · Last three answers")).toBeVisible();
  const comparison = page.getByRole("table");
  await expect(comparison.getByText("Internal gaps")).toBeVisible();
  await expect(comparison.getByText("Words per minute")).toHaveCount(0);
});

test("saving a recording and a note requires explicit choices", async ({ page }) => {
  await openDesktop(page);
  await practice(page);
  await page.getByLabel(/Keep this recording/).check();
  await page.getByLabel("Keep the text of this answer").check();
  await page.getByText("Reflect on this answer").click();
  await page.getByLabel("I explained my reasons.").selectOption("3");
  await page.getByLabel(/Save a private note/).fill("Try leading with Thursday.");
  await press(page, "Save and finish");
  await press(page, "Progress");
  await page.getByRole("button", { name: /Ship or wait\?/ }).click();
  const modal = page.getByRole("dialog");
  await expect(modal.getByText("Try leading with Thursday.")).toBeVisible();
  await expect(modal.getByText(/checkout is broken/)).toBeVisible();
  await expect(modal.getByText("Your ratings")).toBeVisible();
  await expect(modal.getByText("Yes", { exact: true })).toBeVisible();
  await press(page, "Marked at 0:00");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await modal.getByRole("button", { name: "Close" }).click();
  await press(page, "Clear history");
  await press(page, "Cancel");
  await press(page, "Clear history");
  await press(page, "Delete all practices");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
});

test("changing the selected take keeps recordings, ratings and notes private to that take", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  await press(page, "Settings");
  await page.getByRole("switch", { name: "Larger text" }).check();
  await press(page, "Today");
  await practice(page);
  await page.locator("html").evaluate((root) => root.setAttribute("dir", "rtl"));
  const audio = page.getByLabel(/Keep this recording/);
  const text = page.getByLabel("Keep the text of this answer");
  const rating = page.getByLabel("I explained my reasons.");
  const note = page.getByLabel(/Save a private note/);
  const take = page.getByLabel("Take to keep");
  await audio.check();
  await text.check();
  await page.getByText("Reflect on this answer").click();
  await rating.selectOption("3");
  await note.fill("Only for my first answer.");
  await take.selectOption("1");
  await expect(audio).not.toBeChecked();
  await expect(text).not.toBeChecked();
  await expect(note).toHaveValue("");
  await expect(rating).toHaveValue("");
  await take.selectOption("0");
  await expect(audio).toBeChecked();
  await expect(note).toHaveValue("Only for my first answer.");
  await take.selectOption("1");
  await rating.selectOption("2");
  await note.fill("ملاحظة عن الموعد");
  await expect(note).toHaveCSS("direction", "rtl");
  expect(await page.getByRole("dialog").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await press(page, "Save and finish");
  await press(page, "Progress");
  await page.getByRole("button", { name: /Ship or wait\? · Follow-up/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("ملاحظة عن الموعد")).toHaveCSS("direction", "rtl");
  await expect(dialog.getByText("Partly")).toBeVisible();
  await expect(dialog.getByText(/Only for my first answer|checkout is broken/)).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Play answer" })).toHaveCount(0);
});

test("a storage error keeps the take available for review and retry", async ({ page }) => {
  await openDesktop(page, { saveError: true });
  await practice(page);
  await press(page, "Save and finish");
  await expect(page.getByRole("alert")).toContainText("disk space");
  await press(page, "Back to review");
  await press(page, "Play answer");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
});

test("a disconnected device leaves the interrupted take available without coaching metrics", async ({
  page,
}) => {
  await openDesktop(page, { interrupted: true });
  await press(page, "Start practice");
  await press(page, "Start speaking");
  await expect(page.getByText(/Some audio is missing/)).toBeVisible();
  await press(page, "Ask a follow-up");
  await expect(page.getByRole("combobox", { name: "Microphone for this practice" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  await press(page, "Continue without recording");
  await press(page, "Continue");
  await press(page, "Answer");
  await expect(page.getByText("Pitch range")).toHaveCount(0);
  await expect(page.getByText("Internal gaps")).toHaveCount(0);
});

test("one unreadable summary can be removed without clearing history", async ({ page }) => {
  await openDesktop(page, { damagedEntry: true });
  await practice(page);
  await press(page, "Save and finish");
  await press(page, "Progress");
  await page.getByRole("button", { name: /Unreadable summary/ }).click();
  await expect(page.getByText("This summary could not be read.")).toBeVisible();
  await press(page, "Delete");
  await press(page, "Delete practice");
  await expect(page.getByRole("button", { name: /Ship or wait\?/ })).toBeVisible();
  await expect(page.getByText("Unreadable summary")).toHaveCount(0);
});

test("a saved recording keeps its interruption warning", async ({ page }) => {
  await openDesktop(page, { interrupted: true });
  await press(page, "Start practice");
  await press(page, "Start speaking");
  await press(page, "Finish");
  await page.getByLabel(/Keep this recording/).check();
  await press(page, "Save and finish");
  await press(page, "Progress");
  await page.getByRole("button", { name: /Ship or wait\?/ }).click();
  await expect(page.getByRole("dialog").getByText(/recording was interrupted/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
});
