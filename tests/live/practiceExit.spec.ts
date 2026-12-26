import { expect, test } from "@playwright/test";
import { begin, hangUp, ready, reply, review } from "../support/conversation";
import { press } from "../support/desktop";
import { command, enlargeText, stored } from "../support/features";
import { list, requests, set, settle } from "../support/sessions";

test("practice controls stay with the task and leave the window edge clear", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page);
  await enlargeText(page);
  async function checkStep(exitName: string) {
    await expect(page.getByRole("banner")).toHaveCount(0);
    await expect(page.locator(".window-drag:visible")).toBeEmpty();
    const exit = page.getByRole("main").getByRole("button", { name: exitName, exact: true });
    await expect(exit).toBeVisible();
    await expect(page.getByLabel("Conversation model")).toHaveCount(0);
    return exit;
  }
  await checkStep("Start");
  await begin(page);
  const end = await checkStep("End call");
  await expect(end).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("meter")).toBeVisible();
  const mute = page.getByRole("button", { name: "Mute", exact: true });
  const top = (await mute.boundingBox())?.y;
  expect((await end.boundingBox())?.y).toBe(top);
  await expect(end).toHaveText("End call");
  await mute.click();
  await expect(page.getByRole("meter")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Call settings" })).toHaveCount(0);
  const unmute = page.getByRole("button", { name: "Unmute" });
  expect((await unmute.boundingBox())?.y).toBe(top);
  await unmute.click();
  await reply(page);
  await hangUp(page);
  await expect(page.getByRole("region", { name: "Conversation timeline" })).toBeVisible();
  const details = await checkStep("Call details");
  await expect(details).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Discard" })).toHaveCount(0);
  await press(page, "Call details");
  const dialog = page.getByRole("dialog", { name: "Call details" });
  await expect(dialog.getByRole("button", { name: "Delete call" })).toBeEnabled();
  await expect(page.getByRole("banner")).toHaveCount(0);
});

test("cancelling End call keeps the same unanswered call muted", async ({ page }) => {
  await ready(page);
  await begin(page);
  const phone = page.getByRole("button", { name: "End call" });
  await phone.click();
  const prompt = page.getByRole("dialog", { name: "End this call?" });
  await expect(prompt).toContainText("You can replay this call in History.");
  await page.keyboard.press("Enter");
  await expect(phone).toBeFocused();
  expect(await stored(page, "conversationEnds")).toBeNull();
  await press(page, "Unmute");
  await expect(page.getByRole("meter")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(phone).toBeEnabled();
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("1");
  await hangUp(page);
  await expect.poll(() => stored(page, "studio")).toBe("idle");
});

test("Escape cancels the setup prompt without starting a call", async ({ page }) => {
  await ready(page, { provider: "off" });
  await press(page, "Start");
  await expect(page.getByRole("dialog", { name: "Connect to OpenAI" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect.poll(() => stored(page, "studio")).toBe("idle");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await stored(page, "conversationStarts")).toBeNull();
});
test("leaving review keeps both voices until deletion is confirmed, even after a storage error", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await review(page);
  await settle(page);
  await enlargeText(page);
  await page.keyboard.press("Escape");
  await expect(page.locator(".library-open")).toHaveCount(1);
  await page.locator(".library-open").click();
  await press(page, "Call details");
  await press(page, "Delete call");
  const prompt = page.getByRole("dialog", { name: "Delete this call?" });
  const confirm = prompt.getByRole("button", { name: "Delete call" });
  const cancel = prompt.getByRole("button", { name: "Cancel" });
  await expect(cancel).toBeFocused();
  await expect(confirm).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Call details" })).toBeVisible();
  expect(await list(page)).toHaveLength(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Play conversation" })).toBeEnabled();
  await press(page, "Call details");
  await press(page, "Delete call");
  await set(page, "archiveFailure", "archive_remove");
  await confirm.click();
  await expect(page.getByRole("alert")).toBeInViewport({ ratio: 1 });
  await expect(cancel).toBeFocused();
  expect(await list(page)).toHaveLength(1);
  await page.evaluate(() => sessionStorage.removeItem("archiveFailure"));
  await confirm.click();
  await expect(page.getByText("No saved practices yet")).toBeVisible();
  expect(await list(page)).toHaveLength(0);
});

test("a window close supersedes the discard choice and can be cancelled", async ({ page }) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await press(page, "End call");
  await press(page, "Discard");
  const deleting = page.getByRole("dialog", { name: "Delete this call?" });
  await expect(deleting).toBeVisible();
  await expect(deleting.getByRole("button", { name: "Cancel" })).toBeFocused();
  await command(page, "quit");
  const quit = page.getByRole("dialog", { name: "Quit Lisani?" });
  await expect(quit.getByRole("button")).toHaveText(["Cancel", "Quit"]);
  await expect(quit.getByRole("button", { name: "Cancel" })).toBeFocused();
  await expect(deleting).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  expect(await stored(page, "studio")).toBe("busy");
  await press(page, "End call");
  await press(page, "Discard");
  await deleting.getByRole("button", { name: "Discard" }).click();
  await expect(page.getByRole("radio", { checked: true })).toBeFocused();
  expect(await list(page)).toHaveLength(0);
  expect(await requests(page)).toHaveLength(0);
});
