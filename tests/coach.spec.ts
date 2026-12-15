import { expect, type Page, test } from "@playwright/test";
import { review as reviewAnswer } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";

async function review(page: Page) {
  await reviewAnswer(page, {}, true);
  await press(page, "Ask OpenAI…");
  await expect(page.getByRole("dialog")).toContainText("Send to OpenAI?");
  expect(await stored(page, "request_coaching")).toBeNull();
}

test("ending a conversation does not upload the answer or bypass the preview", async ({ page }) => {
  await review(page);
  await expect(page.getByRole("checkbox", { name: "Include timing" })).not.toBeChecked();
  await page.getByRole("combobox", { name: "Focus" }).selectOption("wording");
  await press(page, "Send this text");
  await expect(page.getByText(/State the decision first/)).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("coachingGoal"))).toBe("wording");
  expect(await page.evaluate(() => sessionStorage.getItem("coachingTiming"))).toBeNull();
  expect(await page.evaluate(() => sessionStorage.getItem("sends"))).toBeNull();
  await press(page, "Dismiss");
  await expect(page.getByText(/State the decision first/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ask OpenAI…" })).toBeEnabled();
});

test("pacing needs the measured time and plays the approved gap", async ({ page }) => {
  await review(page);
  const timing = page.getByRole("checkbox", { name: "Include timing" });
  const goal = page.getByRole("combobox", { name: "Focus" });
  await expect(goal.locator('option[value="pacing"]')).toBeDisabled();
  await timing.check();
  await goal.selectOption("pacing");
  await timing.uncheck();
  await expect(goal).toHaveValue("auto");
  await timing.check();
  await goal.selectOption("pacing");
  await press(page, "Send this text");
  await press(page, "Replay pause at 0:03");
  expect(
    await page.evaluate(() => JSON.parse(sessionStorage.getItem("coachingTiming") ?? "null")),
  ).toEqual({
    takeId: 1,
    durationMs: 17000,
    speechMs: 13200,
    gap: { startMs: 3200, endMs: 4200 },
  });
  await expect(page.getByRole("slider")).toHaveValue("2900");
  await press(page, "Choose another focus");
  await expect(timing).not.toBeChecked();
  await press(page, "Cancel");
  await press(page, "Finish");
  await press(page, "Back to review");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
