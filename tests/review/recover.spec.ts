import { expect, test } from "@playwright/test";
import { begin, hangUp, ready, reply, review } from "../support/conversation";
import { press } from "../support/desktop";
import { stored } from "../support/features";
import { latest, reopen, requests, set, settle, yourTurn } from "../support/sessions";

test("the final input delta delivered during hang-up reaches the independent reviewer", async ({
  page,
}) => {
  await ready(page);
  await set(page, "finalDelta", "Actually I need Thursday.");
  await begin(page);
  await page.clock.runFor(1300);
  await hangUp(page);
  const call = await settle(page);
  expect(call.turns.at(-1)?.text).toContain("Actually I need Thursday.");
  const request = (await requests(page))[0];
  expect(request?.turns.at(-1)?.text).toContain("Thursday");
  expect(request?.complete).toBe(true);
  await reopen(page);
  await expect(page.getByText("Actually I need Thursday.")).toBeVisible();
});

test("a late caption cannot overwrite a correction after the peer has closed", async ({ page }) => {
  await ready(page);
  await set(page, "lateReading", " more words");
  await begin(page);
  await reply(page);
  await hangUp(page);
  await settle(page);
  await yourTurn(page);
  await press(page, "Correct transcript");
  await page.getByRole("textbox", { name: "Transcript" }).fill("First answer corrected.");
  await press(page, "Save changes");
  await page.clock.runFor(2000);
  await settle(page, "stale");
  expect((await latest(page)).turns.find((t) => t.speaker === "you")?.text).toBe(
    "First answer corrected.",
  );
});

test("repairing missing words preserves the audio and does not automatically spend again", async ({
  page,
}) => {
  await ready(page, {}, { missingTranscript: true });
  await begin(page);
  await page.clock.runFor(1250);
  await reply(page);
  await hangUp(page);
  const call = await settle(page, "partial");
  await yourTurn(page);
  await press(page, "Correct transcript");
  await page.getByRole("textbox").fill("نحب نبدّل الموعد.");
  await press(page, "Save changes");
  const repaired = await settle(page, "stale");
  expect(repaired.ranges.you).toEqual(call.ranges.you);
  expect(repaired.turns.find((t) => t.speaker === "you")?.original).toBe("");
  expect(await requests(page)).toHaveLength(1);
  await expect(page.locator(".review-access [role=status]")).toHaveText("Transcript changed");
  await press(page, "Call details");
  await press(page, "Retry review");
  await settle(page);
  expect((await requests(page))[1]?.turns.find((t) => t.speaker === "you")?.text).toBe(
    "نحب نبدّل الموعد.",
  );
});

test("audio I/O failure is visible and a second attempt uses the existing save", async ({
  page,
}) => {
  await review(page);
  await settle(page);
  await set(page, "archiveFailure", "archive_media");
  await press(page, "Play conversation");
  await expect(page.getByRole("alert")).toContainText("Playback stopped");
  await page.evaluate(() => sessionStorage.removeItem("archiveFailure"));
  await press(page, "Play conversation");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await stored(page, "conversationStarts")).toBe("1");
});

test("reloading while a turn is saved leaves an interrupted call and no automatic purchase", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await page.clock.runFor(800);
  await reply(page);
  await page.clock.runFor(810);
  await expect.poll(async () => (await latest(page)).turns.length).toBe(3);
  await reopen(page);
  await expect(page.locator(".review-access [role=status]")).toHaveText("Incomplete recording");
  await press(page, "Call details");
  await expect(page.getByRole("dialog")).toContainText("Some parts of this call are missing");
  await expect(page.getByRole("button", { name: "Request review" })).toBeEnabled();
  expect(await requests(page)).toHaveLength(0);
  await press(page, "Done");
  await yourTurn(page);
  await expect(page.locator(".moment-source .quotation")).toContainText("checkout");
});

test("an interrupted call without captions can be corrected after recovery without a paid request", async ({
  page,
}) => {
  await ready(page, {}, { missingTranscript: true });
  await begin(page);
  await page.clock.runFor(1300);
  await reply(page);
  await page.clock.runFor(950);
  await expect.poll(async () => (await latest(page)).speechMs).toBeGreaterThan(300);
  await reopen(page);
  await yourTurn(page);
  await expect(page.locator(".moment-source")).toContainText("No caption");
  await press(page, "Correct transcript");
  await page.getByRole("textbox").fill("Thursday will work.");
  await press(page, "Save changes");
  await expect
    .poll(async () => (await latest(page)).turns.find((t) => t.speaker === "you")?.text)
    .toBe("Thursday will work.");
  expect(await requests(page)).toEqual([]);
});
