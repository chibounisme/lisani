import { expect, test } from "@playwright/test";
import { begin, ready, reply, review } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";

test("a model installed after speaking transcribes the same answer", async ({ page }) => {
  await review(page, { model: "missing" });
  await expect(page.getByRole("button", { name: "Download English" })).toHaveCount(0);
  await press(page, "Play answer");
  await press(page, "Pause playback");
  await press(page, "Add a transcript");
  await press(page, "Download English");
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  expect(await stored(page, "micStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("2");
});

test("a late missing-file reply recovers when English finished installing first", async ({
  page,
}) => {
  const time = Date.now();
  await page.clock.install({ time });
  await ready(page, {}, { model: "missing", delayed: "words" });
  await press(page, "End practice");
  await press(page, "Settings");
  await page.clock.pauseAt(time + 10_000);
  await press(page, "Download English");
  await press(page, "Practice");
  await page.getByRole("button", { name: /Ship or wait/ }).click();
  await begin(page);
  await reply(page);
  await press(page, "End conversation");
  await expect(page.getByText("Transcribing…")).toBeVisible();
  await page.clock.runFor(650);
  await expect
    .poll(async () => {
      await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
      return page.getByText(/checkout is broken/).isVisible();
    })
    .toBe(true);
  await expect(page.getByText(/Download English in Settings/)).toHaveCount(0);
  expect(await stored(page, "micStarts")).toBe("1");
});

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
      page.getByText(/Couldn’t make out|Local transcription is unavailable/),
    ).toBeVisible();
    await press(page, "Play answer");
    await press(page, "Pause playback");
    await press(page, "Enter what you said");
    await page.getByLabel("What you said").fill("Thursday morning.");
    await press(page, "Use correction");
    await expect(page.getByText("Thursday morning.")).toBeVisible();
    await expect(
      page.getByText(/Couldn’t make out|Local transcription is unavailable/),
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
