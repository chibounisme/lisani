import { expect, test } from "@playwright/test";
import { begin, hangUp, ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, stored } from "./features";

test("disconnected Today and menu commands only offer breathing", async ({ page, context }) => {
  await openDesktop(page, { speech: "unavailable", denied: true });
  await context.setOffline(true);
  await expect(page.getByRole("heading", { name: "You’re offline" })).toBeVisible();
  for (const route of ["practice", "rehearsal", "call", "today"]) {
    await command(page, route);
    await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Quick breath" })).toBeEnabled();
  }
  await press(page, "Quick breath");
  await press(page, "Start");
  await expect(page.getByRole("timer", { name: "Starts in" })).toBeVisible();
  await press(page, "Stop");
  await press(page, "Progress");
  await expect(page.getByRole("heading", { name: "No saved practices yet" })).toBeVisible();
  await expect(page.getByRole("button", { name: "New rehearsal" })).toHaveCount(0);
  for (const key of ["micStarts", "studio", "conversationStarts"])
    expect(await stored(page, key)).toBeNull();
  await press(page, "Today");
  await context.setOffline(false);
  await expect(page.getByRole("button", { name: "Review scene" })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("reconnecting preserves a draft and never submits it automatically", async ({
  page,
  context,
}) => {
  await ready(page, { openai: "gpt-live-1.2" });
  await press(page, "End practice");
  await command(page, "rehearsal");
  const draft = page.getByRole("textbox", { name: "What do you want to say?" });
  await draft.fill("Change the date.");
  await context.setOffline(true);
  await expect(page.getByText("Reconnect to rehearse.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Review scene" })).toHaveCount(0);
  await context.setOffline(false);
  await expect(draft).toHaveValue("Change the date.");
  await press(page, "Settings");
  await press(page, "Providers");
  await expect(page.getByText("GPT-Live 1.2", { exact: true })).toBeVisible();
  await command(page, "rehearsal");
  await expect(draft).toBeFocused();
  await expect(draft).toHaveValue("Change the date.");
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "sceneShared")).toBeNull();
  await press(page, "Review scene");
  await begin(page);
  await context.setOffline(true);
  await expect(page.getByText("Reconnect to reply.")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Enter");
  expect(await stored(page, "micStarts")).toBeNull();
  await context.setOffline(false);
  await press(page, "Start speaking");
  const send = page.getByRole("button", { name: "Send reply" });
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
  await expect(page.getByRole("button", { name: "Unmute microphone" })).toBeEnabled();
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
  await press(page, "Start speaking");
  await expect(page.getByRole("meter")).toBeVisible();
  await context.setOffline(true);
  await press(page, "Send reply");
  await expect(page.getByRole("alert")).toContainText("Nothing sent");
  await expect(page.getByText(/may have reached/)).toHaveCount(0);
  await context.setOffline(false);
  await hangUp(page);
  await press(page, "Review my answers");
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("1");
});
