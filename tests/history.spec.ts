import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, ready, reply, review } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";

async function history(page: Page) {
  return page.evaluate(() => Reflect.get(window, "__TAURI_INTERNALS__").invoke("history", {}));
}

test("the summary excludes text, audio and marks unless expressly selected", async ({ page }) => {
  await review(page);
  await press(page, "Answers");
  await press(page, "Mark this moment");
  await press(page, "Finish");
  const options = page.getByRole("group", { name: "Save options" });
  await expect(options).toBeVisible();
  await expect(options.getByText(/checkout is broken/)).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Recordings" })).toHaveValue("none");
  await expect(page.getByLabel("Transcript")).not.toBeChecked();
  await press(page, "Save");
  await expect(page.getByText("Saved to Progress.")).toBeVisible();
  const entries = await history(page);
  expect(entries).toHaveLength(1);
  expect(JSON.stringify(entries)).not.toMatch(/my manager|one more day/i);
  expect(entries[0]).toMatchObject({
    audioId: null,
    markMs: null,
    transcript: null,
    reflection: null,
    hasAudio: false,
    hasText: false,
  });
  expect(entries[0].summary).toMatchObject({
    exercise: "conversation-personal",
    speechMs: 13200,
    durationMs: 17000,
    wpm: 42,
  });
  await press(page, "Progress");
  await page.getByRole("button", { name: /Saved practice/ }).click();
  const entry = page.getByRole("region", { name: /Saved practice/ });
  await expect(entry).toContainText("Only the summary was saved.");
  await expect(entry.getByRole("button", { name: "Play answer" })).toHaveCount(0);
  await page.getByText("Measurements", { exact: true }).click();
  await expect(entry.getByText("13.2 s")).toBeVisible();
  await press(page, "Delete");
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await press(page, "Cancel");
  await expect(page.getByRole("button", { name: "Delete" })).toBeFocused();
  await expect(entry.getByText("13.2 s")).toBeVisible();
  await press(page, "Delete");
  await press(page, "Delete practice");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
});

test("Finish without saving leaves no summary or content", async ({ page }) => {
  await review(page);
  await press(page, "Answers");
  await press(page, "Finish");
  await page.getByRole("combobox", { name: "Recordings" }).selectOption("one");
  await press(page, "Don’t save");
  await page.getByRole("dialog").getByRole("button", { name: "Don’t save" }).click();
  await press(page, "Progress");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
  expect(await history(page)).toEqual([]);
});

test("choosing to keep a recording, a mark, text, and a note persists each", async ({ page }) => {
  await review(page);
  await press(page, "Answers");
  await press(page, "Mark this moment");
  await press(page, "Finish");
  await page.getByRole("combobox", { name: "Recordings" }).selectOption("one");
  await page.getByLabel("Transcript").check();
  await page.getByText("Ratings and note").click();
  await page
    .getByRole("group", { name: "My point came across" })
    .getByRole("button", { name: "Yes" })
    .click();
  await page.getByLabel("Private note").fill("Start with Thursday.");
  await press(page, "Done");
  await press(page, "Save");
  await press(page, "Progress");
  await page.getByRole("button", { name: /Saved practice/ }).click();
  const entry = page.getByRole("region", { name: /Saved practice/ });
  await press(page, "Measurements");
  await expect(entry).toContainText("Start with Thursday.");
  await expect(
    entry.getByRole("region", { name: "Your ratings" }).getByText("Yes", { exact: true }),
  ).toBeVisible();
  await press(page, "Answers");
  await expect(entry).toContainText("checkout is broken");
  await press(page, "Bookmark at 0:00");
  await expect(entry.getByRole("button", { name: "Pause playback" })).toBeVisible();
});

test("answer-specific checkboxes, rating and note never transfer to a different turn", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await page.evaluate(() => sessionStorage.setItem("finalReading", "Ten would be best."));
  await reply(page);
  await hangUp(page);
  await press(page, "Answers");
  await expect(page.getByText("Ten would be best.")).toBeVisible();
  await page.evaluate(() => sessionStorage.removeItem("finalReading"));
  await press(page, "Answer 1");
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await press(page, "Finish");
  await page.getByRole("combobox", { name: "Recordings" }).selectOption("one");
  await page.getByLabel("Transcript").check();
  await page.getByText("Ratings and note").click();
  await page.getByLabel("Private note").fill("Only for answer one.");
  await page
    .getByRole("group", { name: "My point came across" })
    .getByRole("button", { name: "Not yet" })
    .click();
  await press(page, "Done");
  await page.getByLabel("Answer to keep").selectOption("1");
  await expect(page.getByRole("combobox", { name: "Recordings" })).toHaveValue("none");
  await expect(page.getByLabel("Transcript")).not.toBeChecked();
  await page.getByText("Ratings and note").click();
  await expect(page.getByLabel("Private note")).toHaveValue("");
  await expect(
    page.getByRole("group", { name: "My point came across" }).locator("[aria-pressed=true]"),
  ).toHaveCount(0);
  await page.getByLabel("Private note").fill("Second answer.");
  await press(page, "Done");
  await press(page, "Save");
  await expect.poll(() => stored(page, "studio")).toBe("idle");
  const items = await history(page);
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({
    audioId: null,
    transcript: null,
    reflection: "Second answer.",
    summary: { followUp: true, durationMs: 17000, wpm: null },
  });
  expect(JSON.stringify(items)).not.toMatch(
    /Only for answer one|checkout is broken|Ten would be best/,
  );
});
