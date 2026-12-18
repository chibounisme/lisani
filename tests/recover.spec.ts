import { expect, test } from "@playwright/test";
import { review } from "./conversation";
import { press } from "./desktop";

test("a late transcript leaves the draft alone and appears after Cancel", async ({ page }) => {
  await review(page, { delayed: "words" });
  await expect(page.getByText("Transcribing…")).toBeVisible();
  await press(page, "Enter what you said");
  const draft = page.getByLabel("What you said");
  await draft.fill("Please keep this draft.");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await expect(page.getByText("Transcribing…")).toHaveCount(0);
  await expect(draft).toHaveValue("Please keep this draft.");
  await press(page, "Cancel");
  await expect(page.getByRole("button", { name: "Edit transcript" })).toBeFocused();
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
});

test("late transcription cannot replace a correction during review", async ({ page }) => {
  await review(page, { delayed: "words" });
  await expect(page.getByText("Transcribing…")).toBeVisible();
  await press(page, "Enter what you said");
  const sentence = "I need to check the return policy.";
  await page.getByLabel("What you said").fill(sentence);
  await press(page, "Use correction");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await expect(page.getByText(sentence)).toBeVisible();
  await expect(page.getByText("Transcribing…")).toHaveCount(0);
  await expect(page.getByText(/checkout is broken/)).toHaveCount(0);
  await press(page, "Finish");
  await expect(page.getByRole("button", { name: "Save and finish" })).toBeEnabled();
});

for (const transcript of ["empty", "unavailable"] as const) {
  test(`an ${transcript} transcript still allows replay and manual correction`, async ({
    page,
  }) => {
    await review(page, { transcript });
    await expect(
      page.getByText(/Couldn’t make out|English speech recognition is unavailable/),
    ).toBeVisible();
    await press(page, "Play answer");
    await press(page, "Pause playback");
    await press(page, "Enter what you said");
    await page.getByLabel("What you said").fill("Thursday morning.");
    await press(page, "Use correction");
    await expect(page.getByText("Thursday morning.")).toBeVisible();
    await expect(
      page.getByText(/Couldn’t make out|English speech recognition is unavailable/),
    ).toHaveCount(0);
  });
}

test("losing the output device keeps the answer available for replay", async ({ page }) => {
  await review(page, { outputLost: true });
  await press(page, "Play answer");
  await expect(page.getByText(/Check your output device/)).toBeVisible();
  await press(page, "Play answer");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await expect(page.getByText(/Check your output device/)).toHaveCount(0);
});
