import { expect, test } from "@playwright/test";
import { begin, hangUp, ready, reply, review } from "../support/conversation";
import { press } from "../support/desktop";
import { stored } from "../support/features";
import { latest, reopen, requests, set, settle, yourTurn } from "../support/sessions";

test("evidence and actions stay with the selected line after cancelling a correction", async ({
  page,
}) => {
  await review(page);
  await settle(page);
  await page.getByText("What worked").click();
  const source = page.locator(".moment-source .quotation");
  await expect(source).toContainText("checkout");
  await press(page, "Help");
  await press(page, "Back to review");
  await expect(source).toContainText("checkout");
  await page.getByText("Measurements for this reply").click();
  await press(page, "Correct transcript");
  await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
  const field = page.getByRole("textbox", { name: "Transcript" });
  await expect(field).toHaveValue(/checkout/);
  await field.fill("Please delete this draft.");
  await page.keyboard.press("Escape");
  await expect(source).toContainText("checkout");
  await expect(page.locator(".delivery-evidence")).toHaveAttribute("open", "");
  await expect(page.getByRole("button", { name: "Correct transcript" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".annotation").first()).toBeFocused();
  expect((await latest(page)).review?.state).toBe("complete");
});

test("a transcript correction keeps the original audio but clears outdated conclusions", async ({
  page,
}) => {
  await review(page);
  const original = await settle(page);
  await page.getByText("What worked").click();
  await press(page, "Correct transcript");
  const field = page.getByRole("textbox");
  await field.fill(" ".repeat(4));
  await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
  await field.fill("a".repeat(12001));
  await expect(page.getByRole("alert")).toContainText("12,000");
  await field.fill("نحب الخميس، مش الجمعة.");
  await press(page, "Save changes");
  const edited = await settle(page, "stale");
  expect(edited.turns[1]?.original).toBe(original.turns[1]?.text);
  expect(edited.review?.findings).toEqual([]);
  expect(edited.review?.goal).toBeUndefined();
  expect(edited.ranges).toEqual(original.ranges);
  await expect(page.locator(".moment")).not.toContainText("checkout");
  await press(page, "Play the exchange");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await reopen(page);
  await yourTurn(page);
  await press(page, "Correct transcript");
  await press(page, "Restore original text");
  await press(page, "Save changes");
  await expect.poll(async () => (await latest(page)).turns).toEqual(original.turns);
  expect((await latest(page)).review?.state).toBe("stale");
  expect(await requests(page)).toHaveLength(1);
});

test("correcting a partner during analysis cancels stale work and re-review is explicit", async ({
  page,
}) => {
  await ready(page);
  await set(page, "reviewDelay");
  await begin(page);
  await reply(page);
  await hangUp(page);
  await expect.poll(() => stored(page, "reviewState")).toBe("waiting");
  await page.locator('.exchange[data-speaker="partner"] .spoken').first().click();
  await expect(page.getByRole("button", { name: "Try it privately" })).toHaveCount(0);
  await press(page, "Correct transcript");
  await page.getByRole("textbox").fill("Can you confirm Thursday?");
  await press(page, "Save changes");
  await settle(page, "stale");
  expect(await stored(page, "cancelledReview")).toBeTruthy();
  await page.evaluate(() => {
    sessionStorage.removeItem("reviewDelay");
    window.dispatchEvent(new Event("review-continue"));
  });
  await expect(page.locator(".moment-source")).toContainText("Can you confirm Thursday?");
  expect(await requests(page)).toHaveLength(1);
  await expect(page.locator(".review-access [role=status]")).toHaveText("Transcript changed");
  await press(page, "Call details");
  await press(page, "Retry review");
  await settle(page);
  expect((await requests(page))[1]?.turns[0]?.text).toBe("Can you confirm Thursday?");
});

test("seeking and marking a missed moment keeps personal judgments separate from the model", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await page.clock.runFor(2200);
  await reply(page);
  await hangUp(page);
  await settle(page);
  const seek = page.getByRole("slider");
  await seek.press("ArrowRight");
  await expect(seek).toHaveValue("1000");
  await press(page, "Add a moment");
  await expect(page.getByRole("heading", { name: "Your moment" })).toBeVisible();
  await page.locator(".experience summary").click();
  await press(page, "Yes");
  await expect(page.getByRole("button", { name: "Yes" })).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(async () => Object.values((await latest(page)).decisions)[0]?.difficulty)
    .toBe("yes");
  const manual = (await latest(page)).moments.find((m) => m.kind === "manual");
  expect(manual).toMatchObject({ startMs: 1000 });
  await reopen(page);
  await page
    .locator(".conversation-timeline")
    .getByText("Your moment", { exact: true })
    .first()
    .click();
  await page.locator(".experience summary").click();
  await expect(page.getByRole("button", { name: "Yes" })).toHaveAttribute("aria-pressed", "true");
  await press(page, "Undo");
  await press(page, "Dismiss");
  await expect(page.getByText("Dismissed", { exact: true })).toBeVisible();
  await press(page, "Undo");
  await press(page, "Keep this moment");
  expect(await requests(page)).toHaveLength(1);
});
