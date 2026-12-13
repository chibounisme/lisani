import { expect, test } from "@playwright/test";
import { openDesktop } from "./desktop";
import { expectStableBox } from "./layout";

test("the speaker can pause in silence, finish, replay, and discard", async ({ page }) => {
  await openDesktop(page);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Start practice").click();
  await button("Start speaking").click();
  await expect(page.getByText("Recording", { exact: true })).toBeVisible();
  await button("Done speaking").click();
  await button("Play answer").click();
  await expect(button("Pause playback")).toBeVisible();
  await button("Pause playback").click();
  await button("End practice").click();
  await button("Discard session").click();
  await expect(button("Start practice")).toBeVisible();
});

test("editing an answer changes the question and removes outdated suggestions", async ({
  page,
}) => {
  await openDesktop(page);
  const press = (name: string) => page.getByRole("button", { name, exact: true }).click();
  await press("Start practice");
  await press("Start speaking");
  await press("Done speaking");
  await press("Ask a follow-up");
  await expect(page.getByRole("heading", { name: /checkout before deciding/ })).toBeVisible();
  await press("Edit transcript");
  await page
    .getByRole("textbox", { name: "What you said" })
    .fill("We should check whether the tests pass before we release.");
  await press("Use correction");
  await expect(page.getByRole("heading", { name: /test covers/ })).toBeVisible();
  await press("Start speaking");
  await press("Done speaking");
  await expect(page.getByRole("heading", { name: "Listen back" })).toBeVisible();
  await press("Answer");
  await press("Timing and delivery");
  await expect(
    page.getByText("We should check whether the tests pass before we release.", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/due to the fact/)).toHaveCount(0);
  await press("Try another take");
  await expect(page.getByRole("heading", { name: /two customers/ })).toBeVisible();
});

test("the prompt stays still while recording and the keyboard controls the mic", async ({
  page,
}) => {
  await openDesktop(page);
  await page.getByRole("button", { name: "Start practice" }).click();
  const question = page.getByRole("heading", { level: 1 });
  const before = await question.boundingBox();
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(page.getByRole("button", { name: "Done speaking" })).toBeVisible();
  await expectStableBox(question, before);
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
});
test("permission denial leaves a route to an answer without a microphone", async ({ page }) => {
  await openDesktop(page, { denied: true });
  const press = (name: string) => page.getByRole("button", { name, exact: true }).click();
  await press("Start practice");
  await press("Start speaking");
  await expect(page.getByRole("alert")).toContainText("System Settings");
  await press("Continue without recording");
  await page.getByRole("textbox").fill("I would wait for test results.");
  await press("Continue");
  await press("Ask a follow-up");
  await expect(page.getByRole("heading", { name: /test covers/ })).toBeVisible();
});

test("Escape asks before discarding and a second press returns to review", async ({ page }) => {
  await openDesktop(page);
  for (const name of [
    "Start practice",
    "Start speaking",
    "Done speaking",
    "Ask a follow-up",
    "Start speaking",
    "Done speaking",
  ])
    await page.getByRole("button", { name, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "End this practice?" });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole("heading", { name: "Listen back" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Discard session" }).click();
  await expect(page.getByRole("button", { name: "Start practice" })).toBeVisible();
});
