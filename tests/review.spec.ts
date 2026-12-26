import { expect, test } from "@playwright/test";
import { begin, hangUp, ready, reply, review } from "./conversation";
import { press } from "./desktop";
import { enlargeText, stored } from "./features";

test("transcript actions follow the wording and stay together below the editor", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await review(page);
  await press(page, "Answers");
  await enlargeText(page);
  await page.locator("html").evaluate((root) => root.setAttribute("dir", "rtl"));
  const edit = page.getByRole("button", { name: "Edit" });
  const words = page.getByText(/checkout is broken/);
  await expect(words).toBeVisible();
  const bottom = await words.evaluate((el) => el.getBoundingClientRect().bottom);
  expect((await edit.boundingBox())?.y).toBeGreaterThanOrEqual(bottom);
  await edit.click();
  const draft = page.getByLabel("What you said");
  const cancel = page.getByRole("button", { name: "Cancel" });
  const save = page.getByRole("button", { name: "Save changes" });
  await expect(draft).toBeFocused();
  const hint = page.getByText(/Editing removes/);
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
  await press(page, "Answers");
  const stats = page.getByRole("button", { name: "Speech analysis" });
  await expect(stats).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await expect(
    page.getByText(/score|correct words|similarity|Switch to|Ask a follow-up/i),
  ).toHaveCount(0);
  await stats.click();
  await expect(page.getByText("13.2 s")).toBeVisible();
  await expect(page.getByText("42 wpm")).toBeVisible();
  await press(page, "Answers");
  await press(page, "Edit");
  await page.getByLabel("What you said").fill("I would wait.");
  await press(page, "Save changes");
  await expect(page.getByRole("button", { name: "Edit" })).toBeFocused();
  await expect(page.getByText("Your wording")).toBeVisible();
  await press(page, "Speech analysis");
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
  await hangUp(page);
  await press(page, "Answers");
  const edit = page.getByRole("button", { name: "Edit" });
  await edit.press("Enter");
  const draft = page.getByRole("textbox", { name: "What you said" });
  await expect(draft).toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await draft.fill("Please leave this unchanged.");
  await expect(page.getByRole("button", { name: "Answer 1", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Feedback" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Finish" })).toHaveCount(0);
  await press(page, "Play answer");
  await expect(page.getByRole("button", { name: "Speech analysis" })).toBeDisabled();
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

test("missing Live words keep playback and avoid a second transcription request", async ({
  page,
}) => {
  await review(page, { transcript: "empty" });
  await press(page, "Answers");
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  expect(await stored(page, "transcribed")).toBeNull();
  await press(page, "Finish");
  await expect(page.getByLabel("Transcript")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
});

test("a disconnected device never produces an invented review or partial upload", async ({
  page,
}) => {
  await ready(page, {}, { interrupted: true });
  await begin(page);
  await press(page, "Record");
  await expect(page.getByRole("alert")).toContainText("Recording interrupted");
  await expect(page.getByRole("button", { name: "Record" })).toBeEnabled();
  expect(await stored(page, "conversationReplies")).toBe("1");
  await hangUp(page);
  await expect(page.getByRole("heading", { name: "Review", exact: true })).toHaveCount(0);
});

test("the audio check blocks a clipped answer before it reaches the partner", async ({ page }) => {
  await ready(page, {}, { delayed: "clipping" });
  await begin(page);
  await press(page, "Record");
  await press(page, "Send");
  await expect(page.getByText("Checking audio…")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await expect(page.getByRole("alert")).toContainText("microphone limit");
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("Hear your first answer selects the first recording and starts playback", async ({ page }) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await reply(page);
  await hangUp(page);
  await press(page, "Hear your first answer");
  await expect(page.getByRole("button", { name: "Answer 1", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await press(page, "Answer 2");
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
});
