import { expect, test } from "@playwright/test";
import { begin, ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, stored } from "./features";

test("disconnected Today, Practice and menu commands only offer breathing", async ({
  page,
  context,
}) => {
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
  await expect(page.getByRole("button", { name: "Start rehearsing" })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("reconnecting preserves a draft and never submits it automatically", async ({
  page,
  context,
}) => {
  await ready(page, { openai: "gpt-6-luna" });
  await press(page, "End practice");
  await command(page, "rehearsal");
  const draft = page.getByRole("textbox", { name: "What do you want to say?" });
  await draft.fill("Change the date.");
  await context.setOffline(true);
  await expect(page.getByText("Reconnect to rehearse.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start rehearsing" })).toHaveCount(0);
  await context.setOffline(false);
  await expect(draft).toHaveValue("Change the date.");
  await press(page, "Settings");
  await press(page, "Providers");
  await expect(page.getByLabel("Conversation model")).toHaveValue("gpt-6-luna");
  await command(page, "rehearsal");
  await expect(draft).toBeFocused();
  await expect(draft).toHaveValue("Change the date.");
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "sceneShared")).toBeNull();
  await press(page, "Start rehearsing");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText("Reconnect to reply.")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Enter");
  expect(await stored(page, "micStarts")).toBeNull();
  await context.setOffline(false);
  await press(page, "Start speaking");
  await press(page, "Review transcript");
  const send = page.getByRole("button", { name: "Send transcript" });
  await expect(send).toBeEnabled();
  await context.setOffline(true);
  await expect(send).toBeDisabled();
  await context.setOffline(false);
  await expect(send).toBeEnabled();
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("1");
  await send.click();
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  expect(await stored(page, "conversationTurn")).toBe(JSON.stringify({ kind: "audio", id: 1 }));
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
  await press(page, "End conversation");
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("1");
});
