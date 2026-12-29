import { expect, test } from "@playwright/test";
import { begin, beginTimedCall, hangUp, ready, reply, review } from "../support/conversation";
import { press } from "../support/desktop";
import { latest, list, reopen, requests, set, settle, yourTurn } from "../support/sessions";

test("a private assessment survives reopening and never enters a paid re-review", async ({
  page,
}) => {
  await review(page);
  await settle(page);
  await press(page, "Private reflection");
  await press(page, "Difficult");
  await page.getByLabel("Private note").fill("I felt rushed saying Friday.");
  await press(page, "Save changes");
  await expect.poll(async () => (await latest(page)).ease).toBe("hard");
  await reopen(page);
  await press(page, "Private reflection");
  await expect(page.getByLabel("Private note")).toHaveValue("I felt rushed saying Friday.");
  await expect(page.getByRole("button", { name: "Difficult" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await press(page, "Cancel");
  await press(page, "Call details");
  await press(page, "Retry review");
  await expect.poll(async () => (await requests(page)).length).toBe(2);
  await settle(page);
  expect(JSON.stringify(await requests(page))).not.toMatch(/rushed|hard|reflection|decisions/);
  expect((await latest(page)).reflection).toBe("I felt rushed saying Friday.");
});

test("disputing clarity on a shared turn leaves the goal and the other ratings intact", async ({
  page,
}) => {
  await review(page);
  await settle(page);
  await press(page, "Call details");
  await expect(page.locator(".outcome").filter({ hasText: "Your goal" })).toContainText("Goal met");
  await expect(page.locator(".outcome").filter({ hasText: "Clarity" })).toContainText("Clear");
  await page
    .locator(".verdict")
    .filter({ hasText: "Clarity" })
    .getByRole("button", { name: "I disagree" })
    .click();
  await expect.poll(async () => (await list(page))[0]?.clarity).toBeUndefined();
  expect((await list(page))[0]?.goal).toBe("yes");
  await expect(page.getByRole("button", { name: "I disagree" })).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Restore" })).toHaveCount(1);
  await expect(page.locator(".outcome").filter({ hasText: "Clarity" })).toContainText("Disputed");
  await press(page, "Done");
  await reopen(page);
  await press(page, "Call details");
  await press(page, "Restore");
  await expect.poll(async () => (await list(page))[0]?.clarity).toBe("yes");
});

test("possible repeats can be dismissed without cancelling feedback on meaning", async ({
  page,
}) => {
  await ready(page);
  await set(page, "finalReading", "I I need two more days.");
  await beginTimedCall(page);
  await page.clock.runFor(1520);
  await reply(page);
  await page.clock.resume();
  await hangUp(page);
  await settle(page);
  await page.getByText("Possible repeat", { exact: false }).first().click();
  await expect(page.getByText(/From the transcript/)).toBeVisible();
  await press(page, "Dismiss");
  await press(page, "Conversation");
  await expect(page.getByText("Possible repeat", { exact: false })).toHaveCount(0);
  expect((await list(page))[0]).toMatchObject({ clarity: "yes", goal: "yes" });
  await reopen(page);
  await yourTurn(page);
  await page.getByRole("button", { name: /Possible repeat.*Dismissed/ }).click();
  await press(page, "Undo");
  await press(page, "Conversation");
  await expect(page.getByText("Possible repeat", { exact: false })).toBeVisible();
});

test("History loads the right call offline with the microphone and network unused", async ({
  page,
}) => {
  await review(page);
  const original = await settle(page);
  await press(page, "Practice");
  await set(page, "finalReading", "Thursday at four would be fine.");
  await begin(page);
  await reply(page);
  await hangUp(page);
  await settle(page);
  await page.reload();
  await page.evaluate(() => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    window.dispatchEvent(new Event("offline"));
  });
  await press(page, "History");
  await page.locator(".library-open").last().click();
  await expect(page.getByText(/checkout/)).toBeVisible();
  await expect(page.getByText(/Thursday at four/)).toHaveCount(0);
  await yourTurn(page);
  await expect(page.getByRole("button", { name: "Try it privately" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Try a different reply" })).toHaveCount(0);
  await press(page, "Call details");
  await expect(page.getByText(/Reconnect to request/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry review" })).toHaveCount(0);
  expect((await requests(page))[0]?.callId).toBe(original.id);
  expect(await list(page)).toHaveLength(2);
});

test("a cancelled replacement preserves completed feedback, disputes, and the earlier review on disk", async ({
  page,
}) => {
  await review(page);
  await settle(page);
  await press(page, "Call details");
  await page
    .locator(".verdict")
    .filter({ hasText: "Clarity" })
    .getByRole("button", { name: "I disagree" })
    .click();
  await set(page, "reviewDelay");
  await press(page, "Retry review");
  await expect(page.getByText("What worked")).toBeVisible();
  await expect.poll(async () => (await requests(page)).length).toBe(2);
  await press(page, "Cancel review");
  await expect(page.getByText("Showing earlier feedback")).toBeVisible();
  await expect.poll(async () => (await latest(page)).review?.state).toBe("cancelled");
  await reopen(page);
  await expect(page.getByText("What worked")).toBeVisible();
  await expect(page.locator(".review-access [role=status]")).toHaveText("Showing earlier feedback");
  await press(page, "Call details");
  await expect(page.getByRole("button", { name: "Restore" })).toHaveCount(1);
  const panel = page.getByRole("dialog");
  await expect(panel).toContainText("Your earlier review is still here");
  await expect(panel).toContainText("The review stopped");
  await panel.locator("details > summary").filter({ hasText: "What was checked" }).click();
  await expect(panel.locator(".review-coverage")).toHaveCount(2);
  await expect(panel.locator(".review-coverage").first()).toContainText("Audio reviewed");
  await expect(panel.getByText(/Review cancelled/)).toBeVisible();
  expect((await list(page))[0]?.clarity).toBeUndefined();
  expect((await list(page))[0]?.goal).toBe("yes");
  expect(JSON.stringify(await requests(page))).not.toMatch(/previousReview|decisions/);
});
