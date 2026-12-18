import { expect, test } from "@playwright/test";
import { begin, ready, reply, review } from "./conversation";
import { press } from "./desktop";
import { enlargeText, stored } from "./features";

test("transcript actions follow the wording and stay together below the editor", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await review(page);
  await enlargeText(page);
  await page.locator("html").evaluate((root) => root.setAttribute("dir", "rtl"));
  const edit = page.getByRole("button", { name: "Edit transcript" });
  const words = page.getByText(/checkout is broken/);
  await expect(words).toBeVisible();
  const bottom = await words.evaluate((el) => el.getBoundingClientRect().bottom);
  expect((await edit.boundingBox())?.y).toBeGreaterThanOrEqual(bottom);
  await edit.click();
  const draft = page.getByLabel("What you said");
  const cancel = page.getByRole("button", { name: "Cancel" });
  const save = page.getByRole("button", { name: "Use correction" });
  await expect(draft).toBeFocused();
  const hint = page.getByText(/A correction clears/);
  const end = await hint.evaluate((el) => el.getBoundingClientRect().bottom);
  expect((await cancel.boundingBox())?.y).toBeGreaterThanOrEqual(end);
  expect((await cancel.boundingBox())?.y).toEqual((await save.boundingBox())?.y);
  await expect(cancel).toBeInViewport({ ratio: 1 });
  await expect(save).toBeInViewport({ ratio: 1 });
  await cancel.click();
  await expect(edit).toBeFocused();
  await expect(edit).toBeInViewport({ ratio: 1 });
});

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
  await expect(page.getByRole("button", { name: "Edit transcript" })).toBeFocused();
  await expect(page.getByText("Your wording")).toBeVisible();
  await expect(page.getByText("13.2 s")).toBeVisible();
  await expect(page.getByText("42 wpm")).toHaveCount(0);
  await press(page, "Play answer");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
});

test("editing stays with its answer during playback and Escape restores the transcript", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page);
  await begin(page);
  await reply(page);
  await reply(page);
  await press(page, "End conversation");
  const edit = page.getByRole("button", { name: "Edit transcript" });
  await edit.press("Enter");
  const draft = page.getByRole("textbox", { name: "What you said" });
  await expect(draft).toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await draft.fill("Please leave this unchanged.");
  await expect(page.getByRole("button", { name: "Answer 1", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Go to answer 1" }).first()).toBeDisabled();
  await expect(page.getByRole("button", { name: "Finish" })).toBeDisabled();
  await press(page, "Play answer");
  await press(page, "Timing and delivery");
  await expect(draft).toHaveValue("Please leave this unchanged.");
  await page.keyboard.press("Escape");
  await expect(edit).toBeFocused();
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await expect(page.getByText("Discard session")).toHaveCount(0);
  await press(page, "Answer 1");
  await edit.click();
  await draft.fill("Discard this wording too.");
  await press(page, "Cancel");
  await expect(edit).toBeFocused();
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("4");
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
  await press(page, "Send reply");
  await expect(page.getByText("Checking audio…")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await expect(page.getByRole("alert")).toContainText("microphone limit");
  expect(await stored(page, "conversationReplies")).toBe("1");
});
