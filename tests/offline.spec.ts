import { expect, test } from "@playwright/test";
import { begin, ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, stored } from "./features";

test("disconnected Practice and menu commands offer offline features", async ({
  page,
  context,
}) => {
  await openDesktop(page, { speech: "unavailable", denied: true });
  await context.setOffline(true);
  await expect(page.getByRole("heading", { name: "You’re offline" })).toBeVisible();
  for (const route of ["practice", "rehearsal", "call", "today"]) {
    await command(page, route);
    await expect(page.getByRole("main").getByRole("button")).toHaveText([
      "View progress",
      "Try breathing",
    ]);
    await expect(page.getByRole("button", { name: "Breathing", exact: true })).toBeEnabled();
  }
  await press(page, "Breathing");
  await press(page, "Start");
  await expect(page.getByRole("timer", { name: "Starts in" })).toBeVisible();
  await press(page, "Stop");
  await press(page, "Progress");
  await expect(page.getByRole("heading", { name: "No saved practices yet" })).toBeVisible();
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
  await expect(page.getByRole("button", { name: "Start" })).toHaveCount(0);
  await context.setOffline(false);
  await expect(draft).toBeChecked();
  await press(page, "Settings");
  await press(page, "AI settings");
  await expect(page.getByText("GPT-Live 1.2", { exact: true })).toBeVisible();
  await command(page, "rehearsal");
  await expect(draft).toBeFocused();
  await expect(draft).toBeChecked();
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "sceneShared")).toBeNull();
  await begin(page);
  await context.setOffline(true);
  await expect(page.getByText("Reconnect to reply.")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Enter");
  expect(await stored(page, "micStarts")).toBeNull();
  await context.setOffline(false);
  await press(page, "Record");
  const send = page.getByRole("button", { name: "Send" });
  await expect(send).toBeEnabled();
  expect(await stored(page, "conversationReplies")).toBe("1");
  await send.click();
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  expect(await stored(page, "conversationTurn")).toBe(JSON.stringify({ kind: "audio", id: 1 }));
});

test("a live microphone goes quiet on disconnect and stays muted after reconnect", async ({
  page,
  context,
}) => {
  await ready(page, { mode: "natural" });
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByRole("meter")).toHaveCount(0);
  await expect.poll(() => stored(page, "canceled")).toBe("yes");
  await context.setOffline(false);
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  expect(await stored(page, "micStarts")).toBe("1");
  expect(await stored(page, "finished")).toBeNull();
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("a disconnect during the reply leaves the take available to review without sending", async ({
  page,
  context,
}) => {
  await ready(page);
  await begin(page);
  await press(page, "Record");
  await expect(page.getByRole("meter")).toBeVisible();
  await context.setOffline(true);
  await press(page, "Send");
  await expect(page.getByRole("alert")).toContainText("Nothing sent");
  await expect(page.getByText(/may have reached/)).toHaveCount(0);
  await context.setOffline(false);

  await press(page, "Review answers");
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("1");
});
