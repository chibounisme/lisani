import { expect, test } from "@playwright/test";
import { begin, hangUp, ready, reply } from "../support/conversation";
import { press } from "../support/desktop";
import { stored } from "../support/features";
import { latest, reopen, requests, set, settle, yourTurn } from "../support/sessions";

test("every turn and both audio tracks survive a long conversation and restart", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  for (let i = 0; i < 9; i++) {
    await set(page, "finalReading", `I need ${i + 1} days, please.`);
    await page.clock.runFor(650);
    await reply(page);
  }
  await hangUp(page);
  const call = await settle(page);
  expect(call.turns.filter((t) => t.speaker === "you")).toHaveLength(9);
  expect(call.turns.filter((t) => t.speaker === "partner")).toHaveLength(10);
  const [review] = await requests(page);
  expect(review?.turns).toHaveLength(19);
  expect(review?.turns[1]?.text).toBe("I need 1 days, please.");
  expect(review?.turns[17]?.text).toContain("9 days");
  expect(review?.complete).toBe(true);
  expect(call.ranges.you.length).toBeGreaterThan(0);
  expect(call.ranges.partner.length).toBeGreaterThan(0);
  await reopen(page);
  await expect(page.locator(".exchange")).toHaveCount(19);
  await yourTurn(page, 0);
  await expect(page.locator(".moment-source .quotation")).toContainText("1 days");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await press(page, "Conversation");
  await yourTurn(page, 8);
  await expect(page.locator(".moment-source .quotation")).toContainText("9 days");
  expect((await latest(page)).turns).toEqual(call.turns);
});

test("a missing input transcript still allows replay and withholds overall ratings", async ({
  page,
}) => {
  await ready(page, {}, { missingTranscript: true });
  await begin(page);
  await page.clock.runFor(1200);
  await reply(page);
  await hangUp(page);
  const call = await settle(page, "partial");
  expect(call.turns.some((t) => t.speaker === "you" && !t.text)).toBe(true);
  expect(call.review?.goal).toBeUndefined();
  expect((await requests(page))[0]?.complete).toBe(false);
  await expect(page.getByText("No caption")).toBeVisible();
  await yourTurn(page);
  await expect(page.getByRole("button", { name: "Correct transcript" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
});

test("the independent request follows hangup and never uses Live as reviewer", async ({ page }) => {
  await ready(page);
  await begin(page);
  await page.clock.runFor(1800);
  await reply(page);
  expect(await requests(page)).toEqual([]);
  await page.evaluate(() => {
    const original = window.archive;
    window.archive = (command, args) => {
      if (command === "review_call")
        sessionStorage.setItem("closedOnReview", sessionStorage.getItem("conversationState") ?? "");
      return original(command, args);
    };
  });
  await hangUp(page);
  const call = await settle(page);
  expect(await stored(page, "closedOnReview")).toBe("ended");
  const [review] = await requests(page);
  expect(review?.model).toBe("gpt-6.3-astra");
  expect(review?.scene).toEqual(call.scene);
  expect(review?.durationMs).toBe(call.durationMs);
  expect(review?.revision).toBeDefined();
  expect(review?.measurements.some((m) => m.kind === "speech")).toBe(true);
  expect(call.review?.goal?.reason).toBeTruthy();
  await press(page, "Call details");
  await expect(page.getByText("You made your request clear.")).toBeVisible();
});

test("missing measurements keep words, timings and review anchors", async ({ page }) => {
  await ready(page);
  await set(page, "measureFailure");
  await begin(page);
  await page.clock.runFor(900);
  await reply(page);
  await hangUp(page);
  const call = await settle(page);
  expect(call.measured).toEqual([]);
  await yourTurn(page);
  await page.getByText("Measurements for this reply").click();
  await expect(page.getByText(/enough clear speech/)).toBeVisible();
  await expect(page.locator(".moment-source .quotation")).toContainText("checkout");
  expect(await requests(page)).toHaveLength(1);
});
