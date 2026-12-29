import { expect, type Page, test } from "@playwright/test";
import { messages } from "../../src/replay/retry/messages";
import { begin, hangUp, ready, reply, review } from "../support/conversation";
import { press } from "../support/desktop";
import { stored } from "../support/features";
import { latest, list, reopen, requests, set, settle, yourTurn } from "../support/sessions";

async function recordTake(page: Page) {
  await press(page, "Try it privately");
  await expect(page.getByRole("dialog")).toContainText("stays with this call on your device");
  await press(page, "Start take");
  await expect(page.getByRole("button", { name: "Finish take" })).toBeVisible();
  await expect(page.getByRole("dialog").locator(".take-phrase")).toContainText("wait /");
  await page.clock.runFor(2100);
  await press(page, "Finish take");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await stored(page, "finish_take")).toBe("1");
}

test("a failed retry returns to the original review without making another call", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await page.clock.runFor(1200);
  await reply(page);
  await hangUp(page);
  const original = await settle(page);
  await yourTurn(page);
  await press(page, "Try a different reply");
  await set(page, "archiveFailure", "archive_create");
  await press(page, "Start");
  await expect(page.getByRole("alert")).toBeVisible();
  await press(page, "Back to review");
  await expect(page.locator(".moment-notes h2")).toContainText("checkout");
  await press(page, "Conversation");
  await expect(page.locator(".conversation-timeline")).toBeVisible();
  expect((await latest(page)).id).toBe(original.id);
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await requests(page)).toHaveLength(1);
});

test("breathing follows your own words, and private practice keeps the original take", async ({
  page,
}) => {
  await review(page);
  const call = await settle(page);
  await yourTurn(page);
  await page.locator(".phrase-break summary").click();
  const after = page.getByRole("button", { name: messages.en.pauseAfter("wait") });
  await after.click();
  await expect(after).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".phrase")).toContainText("wait /");
  await recordTake(page);
  await expect(page.getByRole("button", { name: "Take 1" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Original", exact: true })).toBeVisible();
  expect((await latest(page)).turns).toEqual(call.turns);
  expect(await list(page)).toHaveLength(1);
  expect(await requests(page)).toHaveLength(1);
  expect(await stored(page, "conversationStarts")).toBe("1");
  await reopen(page);
  await yourTurn(page);
  await press(page, "Take 1");
  await expect(page.getByRole("button", { name: "Take 1" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await press(page, "Original");
  await expect(page.getByRole("button", { name: "Take 1" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await press(page, "Delete take");
  await page.getByRole("dialog").getByRole("button", { name: "Delete take", exact: true }).click();
  await expect(page.getByRole("button", { name: "Take 1" })).toHaveCount(0);
  expect((await latest(page)).takes).toEqual([]);
  expect((await latest(page)).ranges).toEqual(call.ranges);
});

test("blur during a new take stops capture without saving it or changing the conversation", async ({
  page,
}) => {
  await review(page);
  await settle(page);
  await yourTurn(page);
  await press(page, "Try it privately");
  await press(page, "Start take");
  await expect(page.getByRole("button", { name: "Finish take" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect((await latest(page)).takes).toEqual([]);
  expect(await stored(page, "studio")).toBe("idle");
  expect(await requests(page)).toHaveLength(1);
});

test("a paid retry starts from the preceding partner, without the selected answer or later words", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await page.clock.runFor(1200);
  await set(page, "finalReading", "It was my red folder.");
  await reply(page);
  await page.clock.runFor(1100);
  await set(page, "finalReading", "I will bring it in on Saturday.");
  await reply(page);
  await hangUp(page);
  const original = await settle(page);
  await yourTurn(page);
  await press(page, "Try a different reply");
  await expect(page.getByRole("dialog")).toContainText("billed separately");
  expect(await stored(page, "conversationStarts")).toBe("1");
  await press(page, "Start");
  await expect(page.getByRole("meter")).toBeVisible();
  const context = await stored(page, "conversationSetup");
  expect(JSON.parse((await stored(page, "sceneShared")) ?? "null")).toEqual(original.scene);
  expect(context).toContain("Does Tuesday work");
  expect(context).not.toMatch(/red folder|Saturday/);
  await set(page, "finalReading", "Let’s meet at ten.");
  await reply(page);
  await hangUp(page);
  await expect(page.getByRole("button", { name: "Original conversation" })).toBeVisible();
  const retry = await settle(page);
  expect(retry.parentId).toBe(original.id);
  expect(retry.scene).toEqual(original.scene);
  expect(retry).not.toHaveProperty("prior");
  expect(retry.parentAt).toBe(original.turns[1]?.startMs);
  expect(await requests(page)).toHaveLength(2);
  await press(page, "Original conversation");
  await expect(page.locator(".moment-source .quotation")).toHaveText("It was my red folder.");
  await press(page, "Call details");
  await press(page, "Delete call");
  await page.getByRole("dialog").getByRole("button", { name: "Delete call" }).click();
  await expect.poll(() => list(page)).toEqual([]);
});

for (const [model, allowed] of [
  ["gpt-6.3-astra", true],
  ["gpt-6.3-astra", false],
  ["gpt-6-luna", false],
] as const) {
  test(`${model} camera remains visible, replayable, and review access is ${allowed}`, async ({
    page,
  }) => {
    await ready(page, {}, {}, { reviewer: model, reviewVideo: allowed || model === "gpt-6-luna" });
    await set(page, "cameraAccess");
    await begin(page);
    const camera = page.getByRole("button", { name: "Turn on camera" });
    await expect(camera).toHaveAccessibleDescription(
      allowed ? /Astra can request frames/ : /won’t receive video/,
    );
    await camera.click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("img", { name: "Your camera preview" })).toBeVisible();
    await expect(page.getByRole("button", { name: /hide.*(preview|camera|self)/i })).toHaveCount(0);
    await page.clock.runFor(1750);
    await reply(page);
    await page.clock.runFor(900);
    await hangUp(page);
    const call = await settle(page);
    expect(call.video).toBe(true);
    expect(call.ranges.camera[0]).toBeDefined();
    expect((await requests(page))[0]?.video).toBe(allowed);
    expect(!!call.review?.videoFrames.length).toBe(allowed);
    await reopen(page);
    await yourTurn(page);
    await expect(page.getByRole("img", { name: "Camera replay" })).toBeVisible();
    await press(page, "Call details");
    await press(page, "Delete video");
    await page.getByRole("dialog").getByRole("button", { name: "Delete video" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await reopen(page);
    const cleaned = await latest(page);
    expect(cleaned.turns).toEqual(call.turns);
    expect(cleaned.ranges.you).toEqual(call.ranges.you);
    expect(cleaned.recoveredCameraMs).toEqual([]);
    expect(cleaned.review?.videoFrames).toEqual([]);
    expect(cleaned.video).toBe(false);
    await expect(page.getByRole("button", { name: "Play conversation" })).toBeEnabled();
  });
}
