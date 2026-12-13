import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

test("one answer shows what Lisani heard with replay, feedback and an optional next step", async ({
  page,
}) => {
  await openDesktop(page);
  for (const label of ["Start practice", "Start speaking", "Done speaking"])
    await press(page, label);
  await expect(page.getByRole("heading", { name: "Listen back" })).toBeVisible();
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await expect(page.getByText("Speech", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/Try “because”/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ask OpenAI…" })).toHaveCount(0);
  await expect(page.getByText(/Could a teammate repeat your decision/)).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("request_coaching"))).toBeNull();
  await press(page, "Timing and delivery");
  await expect(page.getByText("Speech", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Phrase 1/ }).click();
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await press(page, "Pause playback");
  await press(page, "Edit transcript");
  await page.getByLabel("What you said").fill("I would wait because the checkout is broken.");
  await press(page, "Use correction");
  await expect(page.getByText(/Try “because”/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Phrase 1/ })).toHaveCount(0);
  await page.getByRole("button", { name: /0:03 ·/ }).click();
  await expect(page.getByRole("slider")).toHaveValue("2900");
  await expect(page.getByRole("button", { name: "Ask a follow-up" })).toBeVisible();
  await press(page, "Finish");
  await press(page, "Save and finish");
  await press(page, "Progress");
  await expect(page.getByRole("button", { name: /Ship or wait\?/ })).toBeVisible();
});
test("a delayed local transcript finishes before the first summary can be saved", async ({
  page,
}) => {
  await openDesktop(page, { delayed: "words" });
  for (const name of ["Start practice", "Start speaking", "Done speaking"]) await press(page, name);
  await expect(page.getByText(/Transcribing on this device/)).toBeVisible();
  await press(page, "Finish");
  const button = page.getByRole("button", { name: "Save and finish" });
  await expect(button).toBeDisabled();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await expect(page.getByLabel("Keep the text of this answer")).toBeVisible();
  await expect(button).toBeEnabled();
});
test("skipping the follow-up keeps a second opening labeled correctly", async ({ page }) => {
  await openDesktop(page);
  for (const name of [
    "Start practice",
    "Start speaking",
    "Done speaking",
    "Try another take",
    "Start speaking",
    "Done speaking",
  ])
    await press(page, name);
  await expect(page.getByRole("button", { name: "Take 2 · Answer" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("button", { name: "Try another take" })).toHaveCount(0);
  await press(page, "Timing and delivery");
  await expect(page.getByText("Take 1 · 13.2 s")).toBeVisible();
  await press(page, "Ask a follow-up");
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await press(page, "Timing and delivery");
  await expect(page.getByText("Take 1 · 13.2 s")).toHaveCount(0);
  await expect(page.getByText(/Could a teammate repeat your decision/)).toHaveCount(0);
  await press(page, "Finish");
  await expect(page.getByLabel("Take to keep").locator("option:checked")).toHaveText(
    "Take 2 · Follow-up",
  );
});

test("cancel a follow-up or another take and return to the same answer", async ({ page }) => {
  await openDesktop(page);
  for (const name of ["Start practice", "Start speaking", "Done speaking", "Ask a follow-up"])
    await press(page, name);
  const back = page.getByRole("button", { name: "Back to review" });
  await expect(back).toBeVisible();
  await press(page, "Start speaking");
  await expect(back).toBeHidden();
  await press(page, "Cancel recording");
  await back.click();
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await press(page, "Try another take");
  await back.click();
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try another take" })).toBeVisible();
});

test("discarding the second opening still lets the speaker review the first", async ({ page }) => {
  await openDesktop(page);
  for (const name of [
    "Start practice",
    "Start speaking",
    "Done speaking",
    "Try another take",
    "Start speaking",
    "Done speaking",
    "Ask a follow-up",
    "Discard and redo",
    "Back to review",
  ])
    await press(page, name);
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Take 2/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Try another take" })).toBeVisible();
});
