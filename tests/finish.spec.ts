import { expect, test } from "@playwright/test";
import { review } from "./conversation";
import { press } from "./desktop";
import { command, stored } from "./features";

test("cancelling Finish discards the temporary save choices", async ({ page }) => {
  await review(page);
  await press(page, "Finish");
  await page.getByLabel("Keep this recording").check();
  await page.getByLabel("Keep answer text").check();
  await page.getByText("Rating and note").click();
  await page.getByLabel("Private note").fill("Do not save.");
  await page.keyboard.press("Escape");
  await press(page, "Finish");
  await expect(page.getByLabel("Keep this recording")).not.toBeChecked();
  await expect(page.getByLabel("Keep answer text")).not.toBeChecked();
  await page.getByText("Rating and note").click();
  await expect(page.getByLabel("Private note")).toHaveValue("");
});

test("a failed save keeps the take available for playback", async ({ page }) => {
  await review(page, { saveError: true });
  await press(page, "Finish");
  await press(page, "Save and finish");
  await expect(page.getByRole("alert")).toContainText("disk space");
  await press(page, "Back to review");
  await press(page, "Play answer");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  expect(await stored(page, "studio")).toBe("busy");
});

test("retrying a failed close never creates a second entry", async ({ page }) => {
  await review(page);
  await page.evaluate(() => sessionStorage.setItem("refuseClear", "1"));
  await press(page, "Finish");
  await press(page, "Save and finish");
  await expect(page.getByRole("dialog")).toContainText("Saved to Progress.");
  await expect(page.getByRole("alert")).toContainText("release audio");
  await page.evaluate(() => sessionStorage.removeItem("refuseClear"));
  await press(page, "Close practice");
  await press(page, "Progress");
  await expect(page.getByRole("button", { name: /Ship or wait/ })).toHaveCount(1);
});

test("quitting with unsaved answers asks before discarding", async ({ page }) => {
  await review(page);
  await command(page, "quit");
  await expect(page.getByRole("dialog", { name: "Quit Lisani?" })).toBeVisible();
  await page.keyboard.press("Escape");
  await press(page, "Play answer");
  await command(page, "quit");
  await press(page, "Discard and quit");
  await expect.poll(() => stored(page, "studio")).toBe("quit");
});
