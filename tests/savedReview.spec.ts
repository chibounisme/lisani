import { expect, type Page, test } from "@playwright/test";
import { begin, ready, reply, review } from "./conversation";
import { press } from "./desktop";

async function openSaved(page: Page) {
  await press(page, "Save and finish");
  await press(page, "Progress");
  await page.getByRole("button", { name: /Your rehearsal · AI conversation/ }).click();
}

const keepReview = "Keep the scene, partner and feedback";
const advice = "Try offering a specific time.";

test("retained feedback follows its conversation, replay follows the selected answer", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await reply(page);
  await press(page, "End conversation");
  await press(page, "Answer 1");
  await press(page, "Finish");
  await expect(page.getByLabel(keepReview)).not.toBeChecked();
  await page.getByLabel(keepReview).check();
  await page.getByLabel("Keep this recording").check();
  await page.getByLabel("Keep answer text").check();
  await page.getByLabel("Answer to keep").selectOption("1");
  await expect(page.getByLabel(keepReview)).not.toBeChecked();
  await page.getByLabel("Answer to keep").selectOption("0");
  await openSaved(page);
  await expect(page.getByText("Ask my manager for one more day.")).toBeVisible();
  await expect(page.getByText("My manager", { exact: true })).toBeVisible();
  await expect(page.getByText("The final choice was clear.")).toBeVisible();
  await expect(page.getByText(advice)).toBeVisible();
  await expect(page.getByRole("button", { name: /Go to answer/ })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Selected answer · 1" })).toBeVisible();
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await press(page, "Phrase 1 · 0:00");
  await press(page, "Pause playback");
  await page.getByText("Replay moments").click();
  await expect(page.getByText(/Pitch fell about 2.4 semitones/)).toBeVisible();
  await page.getByRole("button", { name: /0:03 ·/ }).click();
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await press(page, "Delete");
  await press(page, "Delete practice");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
});

test("feedback is readable with neither a transcript nor a recording", async ({ page }) => {
  await review(page);
  await press(page, "Finish");
  await page.getByLabel(keepReview).check();
  await openSaved(page);
  await expect(page.getByText(advice)).toBeVisible();
  await expect(page.getByText(/checkout is broken|Replay moments|Only the summary/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Play answer" })).toHaveCount(0);
});

test("keeping the scene after a correction cannot restore stale feedback", async ({ page }) => {
  await review(page);
  await press(page, "Edit transcript");
  await page.getByLabel("What you said").fill("We can meet tomorrow.");
  await press(page, "Use correction");
  await press(page, "Finish");
  await expect(page.getByLabel(keepReview)).toHaveCount(0);
  await page.getByLabel("Keep the scene and partner").check();
  await openSaved(page);
  await expect(page.getByText("Feedback wasn’t available for this conversation.")).toBeVisible();
  await expect(page.getByText(advice)).toHaveCount(0);
  await expect(page.getByText("We can meet tomorrow.")).toHaveCount(0);
});

test("only the current partner's scene, answer numbers and assessment follow that partner", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await press(page, "OpenAI settings");
  await page.getByText("Review scene").click();
  await page.getByLabel("Conversation partner").fill("A librarian");
  await page.getByRole("textbox", { name: "What do you want to say?" }).fill("Ask for a book.");
  await begin(page);
  await reply(page);
  await press(page, "End conversation");
  await press(page, "Finish");
  await page.getByLabel("Answer to keep").selectOption("0");
  await expect(page.getByLabel("Keep the scene and partner")).toBeVisible();
  await page.getByLabel("Answer to keep").selectOption("1");
  await page.getByLabel(keepReview).check();
  await openSaved(page);
  await expect(page.getByText("Ask for a book.")).toBeVisible();
  await expect(page.getByText("A librarian")).toBeVisible();
  await expect(page.getByText(/my manager|one more day/i)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Selected answer · 1" })).toBeVisible();
  await expect(page.getByText(advice)).toBeVisible();
});

test("summary alone shows ratings without the private scene, explanations or next step", async ({
  page,
}) => {
  await review(page);
  await press(page, "Finish");
  await openSaved(page);
  const feedback = page.getByRole("region", { name: "Partner feedback" });
  await expect(feedback.locator("dt")).toHaveText([
    "Message clarity",
    "Relevance",
    "Goal achieved",
  ]);
  await expect(feedback.locator("dd")).toHaveText(["Yes", "Yes", "Partly"]);
  await expect(
    page.getByText(/My manager|specific time|final choice|Try this next|checkout is broken/i),
  ).toHaveCount(0);
});

test("a corrected transcript retains the speaker’s words without stale replay links", async ({
  page,
}) => {
  await review(page);
  await press(page, "Edit transcript");
  await page.getByLabel("What you said").fill("We can meet tomorrow.");
  await press(page, "Use correction");
  await press(page, "Finish");
  await page.getByLabel("Keep this recording").check();
  await page.getByLabel("Keep answer text").check();
  await openSaved(page);
  await expect(page.getByText("We can meet tomorrow.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Phrase/ })).toHaveCount(0);
  await expect(page.getByText("Replay moments")).toBeVisible();
});

test("history opens the right run after switching partners, including offline", async ({
  page,
  context,
}, info) => {
  test.slow();
  await ready(page);
  for (const [index, listener] of ["My manager", "A client", "The project lead"].entries()) {
    if (index) {
      await page
        .getByRole("textbox", { name: "What do you want to say?" })
        .fill("Ask to move our project review to Thursday.");
      await press(page, "Review scene");
      await page.getByLabel("Conversation partner").fill(listener);
    }
    await page.clock.setFixedTime(new Date(2026, 5, 8 + index, 10, 15));
    await page.evaluate(() =>
      sessionStorage.setItem(
        "finalReading",
        "Thursday works better for me. Could we meet in the morning?",
      ),
    );
    await begin(page);
    await reply(page);
    if (index === 1) await reply(page);
    await press(page, "End conversation");
    await press(page, "Finish");
    await page.getByLabel(keepReview).check();
    if (index !== 1) await page.getByLabel("Keep this recording").check();
    if (index !== 0) await page.getByLabel("Keep answer text").check();
    await press(page, "Save and finish");
    await expect(page.getByRole("button", { name: "Review scene" })).toBeVisible();
  }
  await press(page, "View");
  const runs = page.locator(".history .list-row");
  await expect(runs).toHaveText([/The project lead/, /A client/, /My manager/]);
  await expect(page.locator(".run-overview dd")).toHaveText(["3", "4", "1:08", "0:52"]);
  await page.mouse.move(1, 1);
  await page.locator(".app-logo").evaluate((logo: HTMLImageElement) => logo.decode());
  await page.screenshot({ path: info.outputPath("progress.png"), animations: "disabled" });
  await runs.first().click();
  await expect(page.getByText("The project lead", { exact: true })).toBeVisible();
  await expect(page.getByText("Replay moments")).toBeVisible();
  await page.screenshot({ path: info.outputPath("run.png"), animations: "disabled" });
  await page.getByText("Replay moments").click();
  await page.getByText("Measurements", { exact: true }).click();
  const phrase = page.getByRole("button", { name: /Phrase 1/ });
  await phrase.evaluate((node) => node.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: info.outputPath("moments.png"), animations: "disabled" });
  await context.setOffline(true);
  await phrase.click();
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await press(page, "Back to Progress");
  await runs.nth(1).click();
  await expect(page.getByText("A client", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Phrase 1|Play answer|Pause playback/ }),
  ).toHaveCount(0);
  await expect(page.getByText(/Thursday works better/)).toBeVisible();
  await press(page, "Back to Progress");
  await runs.last().click();
  await expect(page.getByText("My manager", { exact: true })).toBeVisible();
  await expect(page.getByText(/Thursday works better/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
});
