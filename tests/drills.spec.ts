import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

async function launch(page: Page, label: string, options?: Parameters<typeof openDesktop>[1]) {
  await openDesktop(page, options);
  await press(page, "Practice");
  await press(page, label);
}

async function typed(page: Page, words: string) {
  await press(page, "Continue without recording");
  await page.getByRole("dialog").getByRole("textbox").fill(words);
  await press(page, "Continue");
}

async function speak(page: Page) {
  await press(page, "Start speaking");
  await press(page, "Done speaking");
}

test("an offer needs a readback and a deliberate response before a booking", async ({ page }) => {
  await launch(page, "Practice call", { denied: true });
  await press(page, "Hide partner captions");
  await expect(page.getByText(/Hello, reception/)).toHaveCount(0);
  await press(page, "Show partner captions");
  await press(page, "Start speaking");
  await expect(page.getByRole("alert")).toContainText("microphone");
  await typed(page, "Can I move Tuesday to Thursday?");
  await press(page, "Hear available times");
  await typed(page, "I can’t do Thursday at three.");
  await expect(page.getByText(/could mean/)).toHaveCount(0);
  await press(page, "Edit transcript");
  await page.getByRole("textbox").fill("Thursday at three, please.");
  await press(page, "Use correction");
  await expect(page.getByText(/Thursday at three, please/)).toHaveCount(1);
  await expect(page.getByText(/could mean/)).toHaveCount(0);
  await press(page, "I chose 3 pm");
  await expect(page.getByText(/Tuesday at 3 pm/)).toBeVisible();
  await typed(page, "Thursday, not Tuesday.");
  await expect(page.getByText(/You’re booked/)).toHaveCount(0);
  await press(page, "I specified Thursday at 3 pm");
  await expect(page.getByText("You’re booked for Thursday at 3 pm.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Check with a listener" })).toBeVisible();
  await expect(page.getByText(/Not checked/)).toHaveCount(0);
  await press(page, "Try a test");
  await expect(page.getByRole("button", { name: "Give me a cue" })).toHaveCount(0);
  await typed(page, "Can we change my visit?");
  await press(page, "Stop test");
  await expect(page.getByText(/Test incomplete/)).toBeVisible();
  await press(page, "Finish");
  await press(page, "Save and finish");
  await press(page, "Progress");
  await expect(page.getByRole("button", { name: /Practice call · Test incomplete/ })).toBeVisible();
});

test("the client asks for approval after a preview and leaves a commitment open", async ({
  page,
}) => {
  await launch(page, "Practice call");
  await press(page, "Client deadline");
  await typed(page, "I can send a preview.");
  await press(page, "I offered a preview");
  await expect(page.getByText(/preview alone won’t work/)).toBeVisible();
  await typed(page, "I don’t know yet.");
  await press(page, "I made no commitment");
  await expect(page.getByText(/leave the deadline open/)).toBeVisible();
});

test("questions follow the briefing on request and a test retry is practice", async ({ page }) => {
  await launch(page, "Present and take questions");
  await page.getByText("My notes").click();
  await page.getByLabel("Notes for this briefing").fill("Check availability");
  await expect(page.getByText(/seats are we short/)).toHaveCount(0);
  await speak(page);
  await press(page, "Take questions");
  await typed(page, "Fourteen");
  await press(page, "Take an objection");
  await typed(page, "We can ask for another room.");
  await press(page, "2 · Seat shortage");
  await expect(page.getByText(/14 people without a seat/)).toBeVisible();
  await expect(page.getByText("Fourteen", { exact: true })).toBeVisible();
  await expect(page.getByText(/matches the seat shortage/)).toHaveCount(0);
  await press(page, "Edit transcript");
  await page.getByRole("textbox").fill("Thirteen");
  await press(page, "Use correction");
  await expect(page.getByText("Thirteen", { exact: true })).toBeVisible();
  await expect(page.getByText(/14 people without a seat/)).toBeVisible();
  await expect(page.getByText(/gives a different number/)).toHaveCount(0);
  await press(page, "1 · Briefing");
  await press(page, "Check with a listener");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Play answer" })).toBeVisible();
  await expect(dialog.getByText(/14|74|booked/)).toHaveCount(0);
  await dialog.getByRole("textbox").fill("Reserve a bigger room");
  await press(page, "Compare with task");
  await expect(page.getByText("Reserve a bigger room")).toBeVisible();
  await press(page, "Try a test");
  await expect(page.getByText("74", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Notes for this briefing")).toHaveValue("");
  await typed(page, "I’d like to change rooms.");
  await press(page, "Take questions");
  await typed(page, "We need more chairs.");
  await expect(page.getByText("Listen back")).toHaveCount(0);
  await press(page, "Take an objection");
  await typed(page, "I’ll check the overflow room.");
  await press(page, "Finish");
  await page.getByLabel("Take to keep").selectOption("0");
  await press(page, "Save and finish");
  await press(page, "Progress");
  await expect(page.getByRole("button", { name: /Present and take questions · Test/ })).toHaveCount(
    0,
  );
  await expect(page.getByRole("button", { name: /Present and take questions/ })).toBeVisible();
});

test("a listener picks a door without seeing the marker", async ({ page }) => {
  await launch(page, "Give directions");
  await expect(page.getByText("Use this door")).toBeVisible();
  await typed(page, "Take the door on Oak Street.");
  await expect(page.getByRole("group", { name: "Choose a turn" })).toHaveCount(0);
  await press(page, "Check with a listener");
  await expect(page.getByRole("dialog").getByText("Use this door")).toHaveCount(0);
  await press(page, "Beside the pharmacy");
  await expect(page.getByText(/chose the other door/)).toBeVisible();
  await expect(page.getByText(/Try a different landmark/)).toHaveCount(0);
  await press(page, "Retry this turn");
  await typed(page, "Beside the bakery.");
  await expect(page.getByText(/chose the other door/)).toHaveCount(0);
  await press(page, "End practice");
  await press(page, "Discard session");
});

test("retelling hides the original until review and keeps paraphrases", async ({ page }) => {
  await launch(page, "Retell a message");
  await expect(page.getByText(/village hall/)).toBeVisible();
  await press(page, "Hide message and retell");
  await expect(page.getByText(/village hall/)).toHaveCount(0);
  await typed(page, "Lunch is indoors. Bring a plate at one.");
  await page.getByText("Reveal original message").click();
  await expect(page.getByText(/village hall/)).toBeVisible();
  await press(page, "Try a test");
  await press(page, "Hide message and retell");
  await typed(page, "A fresh message.");
  await press(page, "Practise this turn");
  await press(page, "Hide message and retell");
  await expect(page.getByRole("button", { name: "Give me a cue" })).toBeVisible();
});

test("a verse can be read twice and shuffled without a transcript", async ({ page }) => {
  await launch(page, "Read a verse", { model: "missing" });
  await press(page, "Show marks");
  await expect(page.locator(".reading-line")).toContainText("six / the rain");
  await speak(page);
  await press(page, "Try the last line");
  await speak(page);
  await press(page, "Change the emphasis");
  await speak(page);
  await press(page, "Shuffle recordings");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Play answer" })).toHaveCount(2);
  await expect(dialog.getByText(/Intended correction/)).toHaveCount(0);
  await dialog.getByLabel("Recording 1").selectOption("Unclear");
  await dialog.getByLabel("Recording 2").selectOption("landmark");
  await press(page, "Reveal intentions");
  await expect(dialog.getByText(/Intended correction/)).toHaveCount(2);
  await press(page, "Return to review");
  await press(page, "Try a test");
  await expect(page.getByText(/Leave a voice message/)).toBeVisible();
  await expect(page.getByText(/Beneath the clock/)).toHaveCount(0);
});

test("an interrupted test keeps playback without inventing an emphasis judgment", async ({
  page,
}) => {
  await launch(page, "Change emphasis", { interrupted: true });
  await press(page, "Test");
  await press(page, "Start speaking");
  await expect(page.getByText(/Test incomplete/)).toBeVisible();
  await press(page, "Play answer");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Shuffle recordings" })).toHaveCount(0);
});

test("a personal passage keeps its direction and its original words when marking pauses", async ({
  page,
}) => {
  await launch(page, "Pace a sentence");
  await press(page, "My own text");
  await page.getByLabel("Your passage").fill("أهلاً يا ليلى");
  await press(page, "Use my words");
  await expect(page.locator(".reading-line")).toHaveCSS("direction", "rtl");
  await press(page, "Move a mark");
  await page.getByRole("textbox").fill("أهلاً / يا");
  await expect(page.getByRole("button", { name: "Use marks" })).toBeDisabled();
  await page.getByRole("textbox").fill("أهلاً / يا ليلى");
  await press(page, "Use marks");
  await expect(page.locator(".reading-line")).toContainText("أهلاً / يا ليلى");
  await speak(page);
  await press(page, "Mark this moment");
  await page.getByLabel(/Your note at/).selectOption("I took a breath here");
  await press(page, "Retry this turn");
  await expect(page.locator(".reading-line")).toContainText("أهلاً / يا ليلى");
  await speak(page);
  await expect(page.getByLabel(/Your note at/)).toHaveCount(0);
  await press(page, "1 · Request");
  await expect(page.getByLabel(/Your note at/)).toHaveValue("I took a breath here");
  await press(page, "Remove mark");
  await press(page, "Mark this moment");
  await expect(page.getByLabel(/Your note at/)).toHaveValue("");
  await press(page, "End practice");
  await press(page, "Discard session");
});

test("a late result remains with the engineer, away from a different audience", async ({
  page,
}) => {
  await launch(page, "Switch audiences", { delayed: "words" });
  await speak(page);
  await press(page, "Switch to the customer");
  await typed(page, "You can sign in again.");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await expect(page.getByText("You can sign in again.")).toBeVisible();
  await expect(page.getByText(/checkout is broken/)).toHaveCount(0);
  await press(page, "1 · Engineer");
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
});

test("cancelling or redoing a take waits for the local audio to be discarded", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await launch(page, "Present and take questions", { delayDiscard: true, mac: true });
  for (const button of ["Cancel recording", "Redo this turn"]) {
    await expect(page.getByRole("button", { name: "Start speaking" })).toBeInViewport({ ratio: 1 });
    await press(page, "Start speaking");
    await expect(page.getByRole("button", { name: "Done speaking" })).toBeInViewport({ ratio: 1 });
    if (button === "Redo this turn") await press(page, "Done speaking");
    await press(page, button);
    await expect(page.getByRole("button", { name: "End practice" })).toBeDisabled();
    await page.keyboard.press("Meta+Enter");
    await page.evaluate(() => window.dispatchEvent(new Event("allow-discard")));
    await expect(page.getByRole("button", { name: "End practice" })).toBeEnabled();
  }
  expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBe("2");
  await press(page, "End practice");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
