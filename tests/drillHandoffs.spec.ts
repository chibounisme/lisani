import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

async function answer(page: Page, words: string) {
  await press(page, "Continue without recording");
  await page.getByRole("dialog").getByRole("textbox").fill(words);
  await press(page, "Continue");
}

async function call(page: Page, options?: Parameters<typeof openDesktop>[1]) {
  await openDesktop(page, options);
  await press(page, "Practice");
  await press(page, "Practice call");
  await press(page, "Test");
}

async function offer(page: Page) {
  await answer(page, "Can we move my visit?");
  await press(page, "Hear available times");
  const words = await page.locator(".caller-message").innerText();
  const [, day, time] = /I have (\w+) at \d+ am or (\d+ pm)/.exec(words) ?? [];
  if (!day || !time) throw new Error("The desk didn’t give two times.");
  return { day, time };
}

test("review and retry an opening before choosing questions", async ({ page }) => {
  await openDesktop(page);
  await press(page, "Practice");
  await press(page, "Present and take questions");
  await answer(page, "We have more guests than seats.");
  await press(page, "Review now");
  await expect(page.getByRole("button", { name: "Take questions" })).toBeVisible();
  await press(page, "Retry this turn");
  await answer(page, "Please reserve the larger room.");
  await press(page, "Take questions");
  await expect(page.getByText("How many seats are we short?")).toBeVisible();
  await answer(page, "Fourteen.");
  await press(page, "Review now");
  await press(page, "Take an objection");
  await answer(page, "I can check the other rooms.");
  await press(page, "1 · Briefing");
  await expect(page.getByText("We have more guests than seats.")).toBeVisible();
  await press(page, "2 · Briefing");
  await expect(page.getByText("Please reserve the larger room.")).toBeVisible();
});

test("a test readback cannot supply the right booking after an empty response", async ({
  page,
}) => {
  await call(page);
  const { time } = await offer(page);
  await answer(page, time);
  await expect(page.getByText(/I chose|I asked for another/)).toHaveCount(0);
  await press(page, "Continue call");
  await expect(page.getByText(/Shall I book it/)).toBeVisible();
  await answer(page, "");
  await expect(page.getByText(/I specified|I accepted|You’re booked/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Continue call" })).toHaveCount(0);
  await press(page, "Repeat question");
  await expect(page.getByText(/Shall I book it/)).toBeVisible();
  await press(page, "Stop test");
  await expect(page.getByText(/Test incomplete/)).toBeVisible();
  await expect(page.getByText(/You’re booked/)).toHaveCount(0);
});

test("a complete stated slot can be confirmed without a test menu", async ({ page }) => {
  await call(page);
  const { day, time } = await offer(page);
  await answer(page, time);
  await press(page, "Continue call");
  await answer(page, `${day} at ${time}.`);
  await expect(page.getByText(/I specified|I accepted|You’re booked/)).toHaveCount(0);
  await press(page, "Continue call");
  await expect(page.getByText(`You’re booked for ${day} at ${time}.`)).toBeVisible();
  await expect(page.getByText(/Test incomplete/)).toHaveCount(0);
  await press(page, "2 · Test · Choose a time");
  await press(page, "Edit transcript");
  await page.getByRole("textbox").fill(`I can’t make ${time}.`);
  await press(page, "Use correction");
  await press(page, "3 · Test · Readback");
  await expect(page.getByText(/Test incomplete/)).toBeVisible();
  await expect(page.getByText(/You’re booked/)).toHaveCount(0);
});

test("a negated slot leaves the call unscored without recommending a different time", async ({
  page,
}) => {
  await call(page);
  const { day, time } = await offer(page);
  await answer(page, `I can’t do ${day} at ${time}.`);
  await expect(page.getByText(/The call needs a clear choice/)).toBeVisible();
  await expect(page.getByText(/I chose|I specified|You’re booked|Shall I book/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Continue call" })).toHaveCount(0);
});

test("testing a client deadline gives no model answer or inferred promise", async ({ page }) => {
  await call(page);
  await press(page, "Client deadline");
  await answer(page, "I’m still checking.");
  await expect(page.getByText(/I offered a preview|I asked for details/)).toHaveCount(0);
  await press(page, "Hear the follow-up");
  await expect(page.getByText(/What should we expect next/)).toBeVisible();
  await answer(page, "I’ll send you a note.");
  await expect(page.getByRole("heading", { name: "Review", exact: true })).toBeVisible();
  await expect(page.getByText(/Simulated reply|I promised the release/)).toHaveCount(0);
});

test("a missing model allows the speaker to enter what they said without seeing answers", async ({
  page,
}) => {
  await call(page, { model: "missing" });
  const { time } = await offer(page);
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(page.getByText(/I chose|I specified/)).toHaveCount(0);
  await press(page, "Enter what you said");
  await page.getByRole("textbox").fill(time);
  await press(page, "Use correction");
  await press(page, "Continue call");
  await expect(page.getByText(/Shall I book it/)).toBeVisible();
});

test("a background install keeps an open call correction while the transcript catches up", async ({
  page,
}) => {
  const now = Date.now();
  await page.clock.install({ time: now });
  await openDesktop(page, { model: "missing", delayed: "words" });
  await page.clock.pauseAt(now + 10_000);
  for (const label of ["Settings", "Download English", "Practice", "Practice call", "Test"])
    await press(page, label);
  const { time } = await offer(page);
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  const checking = page.getByText(/Checking your recording/);
  await expect(checking).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await press(page, "Enter what you said");
  const draft = page.getByRole("dialog").getByRole("textbox");
  await draft.fill(time);
  await page.clock.runFor(650);
  await expect(checking).toBeAttached();
  await expect(draft).toHaveValue(time);
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await expect(checking).toHaveCount(0);
  await expect(draft).toHaveValue(time);
  await press(page, "Use correction");
  await press(page, "Continue call");
  await expect(page.getByText(/Shall I book it/)).toBeVisible();
});

test("a delayed unusable signal cannot advance to offers", async ({ page }) => {
  await call(page, { delayed: "clipping" });
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(page.getByRole("button", { name: "Hear available times" })).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await expect(page.getByText(/incomplete/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Hear available times" })).toHaveCount(0);
  await press(page, "Stop test");
  await expect(page.getByText(/Test incomplete/)).toBeVisible();
});

test("saving the first test turn waits for the final recording check", async ({ page }) => {
  await openDesktop(page, { delayed: "clipping" });
  await press(page, "Practice");
  await press(page, "Present and take questions");
  await press(page, "Test");
  await answer(page, "We need a larger room.");
  await press(page, "Take questions");
  await answer(page, "We need more chairs.");
  await press(page, "Take an objection");
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await press(page, "Finish");
  await page.getByLabel("Take to keep").selectOption("0");
  await expect(page.getByRole("button", { name: "Save and finish" })).toBeDisabled();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await press(page, "Save and finish");
  await press(page, "Progress");
  await expect(
    page.getByRole("button", { name: /Present and take questions · Test incomplete/ }),
  ).toBeVisible();
});

test("redoing a call turn discards the previous listener’s answer", async ({ page }) => {
  await openDesktop(page);
  await press(page, "Practice");
  await press(page, "Practice call");
  await offer(page);
  await answer(page, "Thursday at three.");
  await press(page, "Review now");
  await press(page, "Check with a listener");
  await page.getByRole("dialog").getByRole("textbox").fill("Three o’clock");
  await press(page, "Compare with task");
  await expect(page.getByText("Three o’clock")).toBeVisible();
  await press(page, "Continue call");
  await press(page, "Redo this turn");
  await answer(page, "I can’t do Thursday.");
  await press(page, "Review now");
  await expect(page.getByText("Three o’clock")).toHaveCount(0);
  await expect(page.getByText(/Listener’s answer/)).toHaveCount(0);
});

test("changing a practice answer requires a new readback choice", async ({ page }) => {
  await openDesktop(page);
  await press(page, "Practice");
  await press(page, "Practice call");
  await offer(page);
  await answer(page, "Thursday at three.");
  await press(page, "I chose 3 pm");
  await answer(page, "Thursday at three.");
  await press(page, "I specified Thursday at 3 pm");
  await expect(page.getByText(/You’re booked/)).toBeVisible();
  await press(page, "Edit transcript");
  await page.getByRole("textbox").fill("No, I can’t book it.");
  await press(page, "Use correction");
  await expect(page.getByText(/You’re booked/)).toHaveCount(0);
  await press(page, "Continue call");
  await press(page, "I left it open");
  await expect(page.getByText(/keep your original appointment/)).toBeVisible();
});
