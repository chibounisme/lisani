import { expect, test } from "@playwright/test";
import { begin, ready, review } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";

test("review keeps timing out of the way and editing never changes the recording", async ({
  page,
}) => {
  await review(page);
  const stats = page.getByRole("button", { name: "Timing and delivery" });
  await expect(stats).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await expect(
    page.getByText(/score|correct words|similarity|Switch to|Ask a follow-up/i),
  ).toHaveCount(0);
  await stats.click();
  await expect(page.getByText("13.2 s")).toBeVisible();
  await expect(page.getByText("42 wpm")).toBeVisible();
  await press(page, "Edit transcript");
  await page.getByLabel("What you said").fill("I would wait.");
  await press(page, "Use correction");
  await expect(page.getByText("Your wording")).toBeVisible();
  await expect(page.getByText("13.2 s")).toBeVisible();
  await expect(page.getByText("42 wpm")).toHaveCount(0);
  await press(page, "Play answer");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
});

test("the first summary waits for a pending transcript before saving", async ({ page }) => {
  await review(page, { delayed: "words" });
  await expect(page.getByText("Transcribing…")).toBeVisible();
  await press(page, "Finish");
  await expect(page.getByRole("button", { name: "Save and finish" })).toBeDisabled();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await expect(page.getByLabel("Keep answer text")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save and finish" })).toBeEnabled();
});

test("a disconnected device never produces an invented review or partial upload", async ({
  page,
}) => {
  await ready(page, {}, { interrupted: true });
  await begin(page);
  await press(page, "Start speaking");
  await expect(page.getByRole("alert")).toContainText("Recording interrupted");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
  expect(await stored(page, "conversationReplies")).toBe("1");
  await press(page, "End conversation");
  await expect(page.getByRole("heading", { name: "Review" })).toHaveCount(0);
});

test("the audio check blocks a clipped answer before it reaches the partner", async ({ page }) => {
  await ready(page, {}, { delayed: "clipping" });
  await begin(page);
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(page.getByText("Checking audio…")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await expect(page.getByRole("alert")).toContainText("microphone limit");
  expect(await stored(page, "conversationReplies")).toBe("1");
});
