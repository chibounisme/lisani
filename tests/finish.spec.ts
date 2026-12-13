import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { command } from "./features";

test("a late replay stop cannot open transcript comparison over Finish", async ({ page }) => {
  await openDesktop(page, { delayed: "send" });
  await press(page, "Settings");
  await press(page, "Coaching");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  for (const label of ["Today", "Start practice", "Start speaking", "Done speaking", "Play answer"])
    await press(page, label);
  const compare = page.getByRole("button", { name: "Compare with OpenAI", includeHidden: true });
  await compare.click();
  await expect(compare).toBeDisabled();
  await press(page, "Finish");
  const sheet = page.getByRole("dialog", { name: "Finish practice" });
  await expect(sheet).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-stop")));
  await expect(compare).toBeEnabled();
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("sends"))).toBeNull();
});

test("canceling Finish restores the drill without keeping consent or stacking Quit", async ({
  page,
}) => {
  await openDesktop(page);
  for (const label of ["Practice", "Give directions", "Start speaking", "Done speaking"])
    await press(page, label);
  await press(page, "Timing and delivery");
  await press(page, "Play answer");
  await press(page, "Finish");
  const sheet = page.getByRole("dialog", { name: "Finish practice" });
  const keep = sheet.getByLabel("Keep this recording");
  await keep.check();
  await command(page, "quit");
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Timing and delivery", expanded: true }),
  ).toBeVisible();
  await press(page, "Finish");
  await expect(keep).not.toBeChecked();
  await press(page, "Back to review");
  await command(page, "quit");
  await expect(page.getByRole("dialog", { name: "Quit Lisani?" })).toBeVisible();
  await press(page, "Discard and quit");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("studio"))).toBe("quit");
});

test("ending a practice never refocuses the departing review", async ({ page }) => {
  await openDesktop(page);
  for (const label of ["Start practice", "Start speaking", "Done speaking"])
    await press(page, label);
  const finish = page.getByRole("button", { name: "Finish", exact: true });
  await finish.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Finish practice" })).toBeVisible();
  await page.locator("main").evaluate((review) => {
    review.addEventListener("focusin", () => sessionStorage.setItem("returnedToReview", "yes"));
  });
  await press(page, "Save and finish");
  await expect(page.getByRole("button", { name: "Start practice" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("returnedToReview"))).toBeNull();
});
