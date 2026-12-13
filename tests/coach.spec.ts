import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { command } from "./features";

async function review(page: Page) {
  await openDesktop(page, { mac: true });
  await press(page, "Settings");
  await press(page, "Coaching");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Today");
  for (const name of ["Start practice", "Start speaking", "Done speaking", "Ask OpenAI…"])
    await press(page, name);
  await expect(page.getByRole("dialog")).toContainText("Connect OpenAI");
  await press(page, "Use key until I quit");
  await expect(page.getByRole("dialog")).toContainText("Send to OpenAI?");
  expect(await page.evaluate(() => sessionStorage.getItem("request_coaching"))).toBeNull();
}

test("connecting from a review does not upload the answer or bypass the preview", async ({
  page,
}) => {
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
  await press(page, "Try another take");
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(page.getByText("Try this next")).toHaveCount(0);
});

test("typed answers and personal rehearsals keep private context and timing out of the request", async ({
  page,
}) => {
  await openDesktop(page, { mac: true });
  await press(page, "Settings");
  await press(page, "Coaching");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Today");
  await command(page, "rehearsal");
  await page.getByLabel("What’s happening?").fill("A visitor is arriving.");
  await page.getByLabel("Who’s listening?").fill("a teammate");
  await page.getByLabel("What do you want to happen?").fill("Arrange a desk.");
  await press(page, "Begin rehearsal");
  await press(page, "Continue without recording");
  await page.getByRole("textbox").fill("Could you help?");
  await press(page, "Continue");
  await press(page, "Ask OpenAI…");
  await press(page, "Use key until I quit");
  const preview = page.getByRole("dialog");
  await expect(preview).toContainText("Could you help?");
  await expect(preview).not.toContainText(/visitor|teammate|desk|timing/i);
  await press(page, "Cancel");
  expect(await page.evaluate(() => sessionStorage.getItem("request_coaching"))).toBeNull();
});
