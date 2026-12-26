import { expect, test } from "@playwright/test";
import { begin, hangUp, ready, reply, review } from "./conversation";
import { press } from "./desktop";
import { command, stored } from "./features";

test("cancelling Finish discards the temporary save choices", async ({ page }) => {
  await review(page);
  await press(page, "Finish");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Save practice" })).toBeFocused();
  await page.getByRole("combobox", { name: "Recordings" }).selectOption("one");
  await page.getByLabel("Transcript").check();
  await page.getByText("Ratings and note").click();
  await page.getByLabel("Private note").fill("Do not save.");
  await press(page, "Done");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Finish", exact: true })).toBeFocused();
  await press(page, "Finish");
  await expect(page.getByRole("combobox", { name: "Recordings" })).toHaveValue("none");
  await expect(page.getByLabel("Transcript")).not.toBeChecked();
  await page.getByText("Ratings and note").click();
  await expect(page.getByLabel("Private note")).toHaveValue("");
});

test("Back to review restores the answer, expanded timing and keyboard position", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page);
  await begin(page);
  await reply(page);
  await reply(page);
  await hangUp(page);
  await press(page, "Answers");
  await press(page, "Answer 1");
  await press(page, "Speech analysis");
  const finish = page.getByRole("button", { name: "Finish", exact: true });
  await finish.focus();
  const position = await finish.boundingBox();
  await finish.press("Enter");
  await expect(page.getByRole("main")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Save practice" })).toBeInViewport();
  await expect(page.getByLabel("Answer to keep")).toHaveValue("0");
  await press(page, "Back to review");
  await expect(finish).toBeFocused();
  await expect(finish).toBeInViewport({ ratio: 1 });
  expect((await finish.boundingBox())?.y).toBe(position?.y);
  await expect(page.getByRole("button", { name: "Answer 1", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("button", { name: "Speech analysis" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("old preferences cannot hide the transcript, skip Review or suppress the save prompt", async ({
  page,
}) => {
  await ready(page, { review: false }, {}, { captions: false, english: false, history: false });
  await begin(page);
  await reply(page);
  await hangUp(page);
  await expect(page.getByRole("heading", { name: "Review", exact: true })).toBeFocused();
  await press(page, "Answers");
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await press(page, "Finish");
  await expect(page.getByRole("heading", { name: "Save practice" })).toBeFocused();
  await expect(page.getByRole("switch", { name: "Save a summary on this device" })).toHaveCount(0);
  await expect(page.getByLabel("Transcript")).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Don’t save" })).toBeEnabled();
  expect(await stored(page, "studio")).toBe("busy");
});

test("a failed save keeps the take available for playback", async ({ page }) => {
  await review(page, { saveError: true });
  await press(page, "Finish");
  await press(page, "Save");
  await expect(page.getByRole("alert")).toContainText("disk space");
  await press(page, "Back to review");
  await press(page, "Answers");
  await press(page, "Play answer");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  expect(await stored(page, "studio")).toBe("busy");
});

test("retrying a failed close never creates a second entry", async ({ page }) => {
  await review(page);
  await page.evaluate(() => sessionStorage.setItem("refuseClear", "1"));
  await press(page, "Finish");
  await press(page, "Save");
  await expect(page.getByRole("main")).toContainText("Saved to Progress.");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Back to review" })).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText("release audio");
  await page.evaluate(() => sessionStorage.removeItem("refuseClear"));
  await press(page, "Close practice");
  await press(page, "Progress");
  await expect(page.getByRole("button", { name: /Saved practice/ })).toHaveCount(1);
});

test("quitting with unsaved answers asks before discarding", async ({ page }) => {
  await review(page);
  await command(page, "quit");
  await expect(page.getByRole("dialog", { name: "Quit Lisani?" })).toBeVisible();
  await page.keyboard.press("Escape");
  await press(page, "Answers");
  await press(page, "Play answer");
  await command(page, "quit");
  await press(page, "Quit");
  await expect.poll(() => stored(page, "studio")).toBe("quit");
});
