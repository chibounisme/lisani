import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

async function practice(page: Page) {
  for (const name of [
    "Start practice",
    "Start speaking",
    "Done speaking",
    "Start speaking",
    "Done speaking",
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
  await press(page, "Save and finish");
  await press(page, "Progress");
  await page.getByRole("button", { name: /Make the call/ }).click();
  await expect(page.getByText("Only the summary was saved.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Play answer" })).toHaveCount(0);
  await press(page, "Delete");
  await press(page, "Delete practice");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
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
  await page.getByRole("button", { name: /Make the call/ }).click();
  const modal = page.getByRole("dialog");
  await expect(modal.getByText("Try leading with Thursday.")).toBeVisible();
  await expect(modal.getByText(/checkout is broken/)).toBeVisible();
  await expect(modal.getByText("Yes", { exact: true })).toBeVisible();
  await press(page, "Marked at 0:00");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await press(page, "Done");
  await press(page, "Clear history");
  await press(page, "Cancel");
  await press(page, "Clear history");
  await press(page, "Delete all practices");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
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
  await expect(page.getByRole("combobox", { name: "Microphone for this practice" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  await press(page, "Continue without recording");
  await press(page, "Continue");
  await press(page, "See details");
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
  await expect(page.getByRole("button", { name: /Make the call/ })).toBeVisible();
  await expect(page.getByText("Unreadable summary")).toHaveCount(0);
});

test("a saved recording keeps its interruption warning", async ({ page }) => {
  await openDesktop(page, { interrupted: true });
  await press(page, "Start practice");
  await press(page, "Start speaking");
  await press(page, "Continue without recording");
  await press(page, "Continue");
  await press(page, "Finish");
  await page.getByLabel(/Keep this recording/).check();
  await press(page, "Save and finish");
  await press(page, "Progress");
  await page.getByRole("button", { name: /Make the call/ }).click();
  await expect(page.getByRole("dialog").getByText(/recording was interrupted/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
});
