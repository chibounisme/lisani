import { expect, test } from "@playwright/test";
import { begin, hangUp, ready, reply } from "../support/conversation";
import { press } from "../support/desktop";
import { stored } from "../support/features";
import { latest, list, requests, set, settle } from "../support/sessions";

test("the timeline opens before the reviewer responds and is usable during a paid request", async ({
  page,
}) => {
  await ready(page);
  await set(page, "reviewDelay");
  await begin(page);
  await page.clock.runFor(1500);
  await reply(page);
  await hangUp(page);
  await expect(page.getByRole("region", { name: "Conversation timeline" })).toBeVisible();
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await expect.poll(() => stored(page, "reviewState")).toBe("waiting");
  await press(page, "Play conversation");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeEnabled();
  await press(page, "History");
  await expect(page.locator(".library-open")).toContainText(/more time/);
  await page.evaluate(() => window.dispatchEvent(new Event("review-continue")));
  await settle(page);
  await page.locator(".library-open").click();
  await expect(page.getByText("What worked")).toBeVisible();
  expect(await requests(page)).toHaveLength(1);
});

test("cancelling stops the request without destroying the local exchange", async ({ page }) => {
  await ready(page);
  await set(page, "reviewDelay");
  await begin(page);
  await page.clock.runFor(600);
  await reply(page);
  await hangUp(page);
  await expect.poll(() => stored(page, "reviewState")).toBe("waiting");
  await press(page, "Cancel review");
  await expect(page.getByText("Review cancelled")).toBeVisible();
  await settle(page, "cancelled");
  expect(await stored(page, "cancelledReview")).toBeTruthy();
  await page.evaluate(() => window.dispatchEvent(new Event("review-continue")));
  expect((await latest(page)).review?.findings).toHaveLength(0);
  await expect(page.getByRole("button", { name: "Play conversation" })).toBeEnabled();
});

for (const failure of ["reviewInvalid", "reviewFailure"]) {
  test(`${failure} does not trigger a silent paid retry or fallback`, async ({ page }) => {
    await ready(page);
    await set(page, failure);
    await begin(page);
    await reply(page);
    await hangUp(page);
    await settle(page, "failed");
    await expect(page.locator(".review-access [role=status]")).toHaveText("Review unavailable");
    await press(page, "Call details");
    expect(await requests(page)).toHaveLength(1);
    await expect(page.getByRole("dialog")).toContainText(/bills each request/);
    await page.evaluate((k) => sessionStorage.removeItem(k), failure);
    await press(page, "Retry review");
    await settle(page);
    expect((await requests(page)).map((r) => r.model)).toEqual(["gpt-6.3-astra", "gpt-6.3-astra"]);
    expect(await stored(page, "conversationStarts")).toBe("1");
  });
}

test("discarding the call during a delayed review cancels the job and prevents late writes", async ({
  page,
}) => {
  await ready(page);
  await set(page, "reviewDelay");
  await begin(page);
  await reply(page);
  await hangUp(page);
  await expect.poll(() => stored(page, "reviewState")).toBe("waiting");
  await press(page, "Call details");
  await press(page, "Delete call");
  await page.getByRole("dialog").getByRole("button", { name: "Delete call" }).click();
  await expect(page.getByText("No saved practices yet")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("review-continue")));
  expect(await stored(page, "cancelledReview")).toBeTruthy();
  expect(await list(page)).toEqual([]);
});

test("a review never borrows the previous call's user response", async ({ page }) => {
  await ready(page);
  await set(page, "finalReading", "The first version was blue.");
  await begin(page);
  await reply(page);
  await hangUp(page);
  await settle(page);
  await press(page, "Practice");
  await set(page, "finalReading", "Let’s meet on Thursday.");
  await begin(page);
  await reply(page);
  await hangUp(page);
  await settle(page);
  const jobs = await requests(page);
  expect(jobs).toHaveLength(2);
  expect(jobs[0]?.callId).not.toBe(jobs[1]?.callId);
  expect(jobs[1]?.turns.map((t) => t.text).join(" ")).not.toContain("blue");
});

test("an empty assessment offers replay without inventing success or prompting another charge", async ({
  page,
}) => {
  await ready(page);
  await set(page, "reviewNoEvidence");
  await begin(page);
  await page.clock.runFor(1500);
  await reply(page);
  await hangUp(page);
  await settle(page);
  await expect(page.locator(".guide-status")).toContainText("No feedback could be verified");
  await expect(page.locator(".guide-practice")).toHaveCount(0);
  await expect(page.getByText("What worked")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Play conversation" })).toBeEnabled();
  expect(await requests(page)).toHaveLength(1);
});
