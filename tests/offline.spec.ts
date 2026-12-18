import { expect, test } from "@playwright/test";
import { begin, ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, stored } from "./features";

test("disconnected Today, Practice and menu commands only offer breathing", async ({
  page,
  context,
}) => {
  await openDesktop(page, { model: "missing", denied: true });
  await context.setOffline(true);
  await expect(page.getByRole("heading", { name: "You’re offline" })).toBeVisible();
  for (const route of ["practice", "rehearsal", "call", "today"]) {
    await command(page, route);
    await expect(page.getByRole("main").getByRole("button")).toHaveText("Quick breath");
  }
  await press(page, "Quick breath");
  await press(page, "Start");
  await expect(page.getByRole("timer", { name: "Time remaining" })).toBeVisible();
  await press(page, "Done");
  await press(page, "Progress");
  await expect(page.getByRole("heading", { name: "No saved practices yet" })).toBeVisible();
  await expect(page.getByRole("button", { name: "New rehearsal" })).toHaveCount(0);
  for (const key of ["micStarts", "studio", "conversationStarts", "request_coaching"])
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
  await ready(page);
  await press(page, "End practice");
  await command(page, "rehearsal");
  const draft = page.getByRole("textbox", { name: "What do you want to say?" });
  await draft.fill("Change the date.");
  await context.setOffline(true);
  await expect(page.getByText("Reconnect to rehearse.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start rehearsing" })).toHaveCount(0);
  await context.setOffline(false);
  await expect(draft).toHaveValue("Change the date.");
  expect(await stored(page, "sceneShared")).toBeNull();
  await press(page, "Start rehearsing");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText("Reconnect to reply.")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Enter");
  expect(await stored(page, "micStarts")).toBeNull();
  await context.setOffline(false);
  await press(page, "Type a reply");
  await page.getByLabel("Your reply").fill("Would Friday work?");
  await context.setOffline(true);
  await expect(page.getByRole("button", { name: "Send reply" })).toBeDisabled();
  await context.setOffline(false);
  await expect(page.getByLabel("Your reply")).toHaveValue("Would Friday work?");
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
  await press(page, "Done speaking");
  await expect(page.getByRole("alert")).toContainText("Nothing sent");
  await expect(page.getByText(/may have reached/)).toHaveCount(0);
  await context.setOffline(false);
  await press(page, "End conversation");
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("1");
});
