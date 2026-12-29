import { expect, test } from "@playwright/test";
import { begin, hangUp, ready, reply } from "../support/conversation";
import { openDesktop, press } from "../support/desktop";
import { command, stored } from "../support/features";
import { list, requests, set, settle } from "../support/sessions";

test("disconnected Practice and menu commands offer offline features", async ({
  page,
  context,
}) => {
  await openDesktop(page, { denied: true });
  await context.setOffline(true);
  await expect(page.getByRole("heading", { name: "You’re offline" })).toBeVisible();
  for (const route of ["practice", "rehearsal", "call", "today"]) {
    await command(page, route);
    await expect(page.getByRole("main").getByRole("button")).toHaveText([
      "Open history",
      "Try breathing",
    ]);
    await expect(page.getByRole("button", { name: "Breathing", exact: true })).toBeEnabled();
  }
  await press(page, "Breathing");
  await press(page, "Start");
  await expect(page.getByRole("timer", { name: "Starts in" })).toBeVisible();
  await press(page, "Stop");
  await press(page, "History");
  await expect(page.getByRole("heading", { name: "No saved practices yet" })).toBeVisible();
  await expect(page.getByRole("button", { name: "New practice" })).toHaveCount(0);
  await press(page, "Stats");
  await expect(page.locator(".library-stats")).toBeVisible();
  await expect(page.getByRole("button", { name: "New practice" })).toHaveCount(0);
  for (const key of ["micStarts", "studio", "conversationStarts"])
    expect(await stored(page, key)).toBeNull();
  await press(page, "Practice");
  await context.setOffline(false);
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("reconnecting preserves the selected scenario and never submits it automatically", async ({
  page,
  context,
}) => {
  await ready(page, { openai: "gpt-live-1.2" });
  const draft = page.getByRole("radio", { name: "Reschedule an appointment" });
  await draft.check();
  await context.setOffline(true);
  await expect(page.getByText("Connect to the internet to start a conversation.")).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start" })).toHaveCount(0);
  await context.setOffline(false);
  await expect(draft).toBeChecked();
  await expect(page.getByRole("button", { name: "Start", exact: true })).toBeEnabled();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await press(page, "Settings");
  await expect(page.getByRole("button", { name: "Disconnect" })).toBeEnabled();
  await command(page, "rehearsal");
  await expect(draft).toBeFocused();
  await expect(draft).toBeChecked();
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "sceneShared")).toBeNull();
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText("Reconnect to reply.")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(page.getByRole("meter")).toHaveCount(0);
  expect(await stored(page, "micStarts")).toBe("1");
  await context.setOffline(false);
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  expect(await stored(page, "conversationReplies")).toBe("1");
  await reply(page);
  expect(await stored(page, "conversationReplies")).toBe("2");
  expect(await stored(page, "conversationStarts")).toBe("1");
});

test("a live microphone goes quiet on disconnect and stays muted after reconnect", async ({
  page,
  context,
}) => {
  await ready(page);
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByRole("meter")).toHaveCount(0);
  await expect.poll(() => stored(page, "micStops")).toBe("1");
  await context.setOffline(false);
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  expect(await stored(page, "micStarts")).toBe("1");
  expect(await stored(page, "finish_take")).toBeNull();
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("a disconnect during review keeps local replay and never resubmits on reconnect", async ({
  page,
  context,
}) => {
  await ready(page);
  await set(page, "reviewDelay");
  await begin(page);
  await page.clock.runFor(900);
  await reply(page);
  await hangUp(page);
  await expect.poll(() => stored(page, "reviewState")).toBe("waiting");
  await context.setOffline(true);
  await set(page, "reviewFailure");
  await page.evaluate(() => window.dispatchEvent(new Event("review-continue")));
  const call = await settle(page, "failed");
  expect(call.turns.find((t) => t.speaker === "you")?.text).toContain("checkout");
  await expect(page.locator(".review-access [role=status]")).toHaveText("Review unavailable");
  await press(page, "Call details");
  await expect(page.getByRole("dialog")).toContainText("Reconnect to request a review.");
  await expect(page.getByRole("button", { name: "Retry review" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await press(page, "History");
  await page.locator(".library-open").click();
  await press(page, "Play conversation");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await context.setOffline(false);
  await page.clock.runFor(1_000);
  await expect(page.locator(".review-access [role=status]")).toHaveText("Review unavailable");
  await press(page, "Call details");
  await expect(page.getByRole("button", { name: "Retry review" })).toBeEnabled();
  expect(await list(page)).toHaveLength(1);
  expect(await requests(page)).toHaveLength(1);
  expect(await stored(page, "conversationStarts")).toBe("1");
});
