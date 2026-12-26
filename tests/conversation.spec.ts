import { expect, test } from "@playwright/test";
import { begin, hangUp, openRehearsal, ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, enlargeText, stored } from "./features";

test("a manual turn waits for Send and opens review after the call", async ({ page }) => {
  await ready(page, {}, { speech: "unavailable" });
  const settings = page.getByRole("button", { name: "Call settings", exact: true });
  await expect(settings).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Set up AI partner" })).toHaveCount(0);
  await expect(
    page.getByText(/GPT-Live 1\.2 receives|API charges apply while connected/),
  ).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  expect(await stored(page, "conversationStarts")).toBeNull();
  await begin(page);
  await expect(settings).toBeVisible();
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "conversationPreview")).toBe("no");
  await expect(page.getByRole("button", { name: "Type a reply" })).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await press(page, "Record");
  await expect(page.getByRole("meter")).toBeVisible();
  await page.keyboard.press("Escape");
  expect(await stored(page, "conversationReplies")).toBe("1");
  await press(page, "Record");
  await press(page, "Send");
  await expect(
    page.getByRole("heading", { name: "What time on Thursday works for you?" }),
  ).toBeVisible();
  expect(await stored(page, "conversationTurn")).toBe(JSON.stringify({ kind: "audio", id: 1 }));
  await expect(page.getByText("Speech analysis")).toHaveCount(0);
  await hangUp(page);
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await press(page, "Answers");
  await press(page, "Play answer");
  await press(page, "Finish");
  await press(page, "Save");
  await press(page, "Progress");
  await expect(page.getByRole("button", { name: /Saved practice/ })).toBeVisible();
});

test("Live preserves the selected language and waits for audio submission with captions hidden", async ({
  page,
}) => {
  await ready(page, { language: "Arabic" }, {}, false);
  await begin(page);
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null")).toMatchObject({
    model: "gpt-live-1.2",
    voice: "marin",
    language: "Arabic",
  });
  await press(page, "Record");
  expect(await stored(page, "conversationReplies")).toBe("1");
  await press(page, "Send");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  await hangUp(page);
  await press(page, "Answers");
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0);
});

test("denied microphone access leaves retry available without offering a typed answer", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await page.evaluate(() => sessionStorage.setItem("micDenied", "yes"));
  await press(page, "Record");
  await expect(page.getByRole("alert")).toContainText("Allow microphone access");
  await expect(page.getByRole("button", { name: "Type a reply" })).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  expect(await stored(page, "conversationReplies")).toBe("1");
  await page.evaluate(() => sessionStorage.setItem("granted", "yes"));
  await press(page, "Record");
  await press(page, "Send");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  expect(await stored(page, "conversationTurn")).toBe(JSON.stringify({ kind: "audio", id: 1 }));
});

test("stopping a streamed answer ignores late output and makes the next partner start clean", async ({
  page,
}) => {
  await ready(page);
  await page.evaluate(() => sessionStorage.setItem("conversationDelay", "speech"));
  await press(page, "Start");
  await expect(page.getByText("Speaking")).toBeVisible();
  await expect(page.getByRole("button", { name: "Stop reply" })).toHaveCount(0);
  await hangUp(page);
  await openRehearsal(page);
  await page.evaluate(() => {
    sessionStorage.removeItem("conversationDelay");
    sessionStorage.setItem("conversationText", "Can you meet at four?");
  });
  await press(page, "Start");
  await expect(page.getByRole("heading", { name: "Can you meet at four?" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
  await expect(page.getByRole("heading", { name: "Can you meet at four?" })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("2");
});

test("a failed opening keeps the selected model and never retries", async ({ page }) => {
  await ready(page, { openai: "gpt-realtime-2.1" });
  await page.evaluate(() => sessionStorage.setItem("conversationFailure", "opening"));
  await press(page, "Start");
  await expect(page.getByRole("alert")).toContainText("could not reply");
  expect(await stored(page, "conversationReplies")).toBe("1");
  const retry = page.getByRole("button", { name: "Try again" });
  await expect(page.getByRole("button", { name: "Back to setup" })).toHaveCount(0);
  await retry.click();
  await expect(page.getByRole("dialog", { name: "Start again?" })).toBeVisible();
  await press(page, "Cancel");
  await expect(retry).toBeFocused();
  await expect(page.getByRole("alert")).toContainText("could not reply");
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null")).toMatchObject({
    model: "gpt-live-1.2",
  });
  expect(await stored(page, "conversationStarts")).toBe("1");
  await press(page, "Back");
  await expect(page.getByRole("button", { name: "Start", exact: true })).toBeEnabled();
  expect(await stored(page, "studio")).toBe("idle");
});

test("a failed turn keeps the recording available for review", async ({ page }) => {
  await ready(page);
  await begin(page);
  await page.evaluate(() => sessionStorage.setItem("conversationFailure", "reply"));
  await press(page, "Record");
  await press(page, "Send");
  await expect(page.getByRole("alert")).toContainText("could not reply");
  await press(page, "Try again");
  const prompt = page.getByRole("dialog", { name: "Start again?" });
  await expect(prompt.getByRole("button", { name: "Start again" })).toBeEnabled();
  await prompt.getByRole("button", { name: "Review answers" }).click();
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("2");
});

test("missing credentials never trigger an implicit paid call", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  await enlargeText(page);
  await openRehearsal(page);
  await press(page, "Start");
  await expect(page.getByRole("dialog", { name: "Connect to OpenAI" })).toBeVisible();
  await press(page, "Open settings");
  const setup = page.getByRole("dialog", { name: "AI settings" });
  await expect(setup).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(setup.getByRole("button", { name: "Start", exact: true })).toBeDisabled();
  await setup.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Add key");
  await expect(setup.getByText("GPT-Live 1.2", { exact: true })).toBeVisible();
  expect(await setup.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await command(page, "quit");
  await expect(page.getByRole("dialog", { name: "Quit Lisani?" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(setup).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBeNull();
  expect(await stored(page, "sceneShared")).toBeNull();
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("1");
});

test("a canceled camera request sends no frames", async ({ page }) => {
  await ready(page, {}, { mac: true });
  await begin(page);
  await page.evaluate(() => {
    const invoke = window.conversation;
    window.conversation = (cmd, args) => {
      if (cmd === "camera_access") sessionStorage.setItem(cmd, String(args.confirmed));
      return invoke(cmd, args);
    };
  });
  await press(page, "Turn on camera");
  const dialog = page.getByRole("dialog", { name: "Turn on your camera?" });
  await expect(dialog).toContainText("OpenAI");
  await press(page, "Cancel");
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".camera-button")).toHaveAttribute("aria-pressed", "false");
  expect(await stored(page, "camera_access")).toBeNull();
  expect(await stored(page, "micStarts")).toBeNull();
});

test("a disconnected Live session stops new turns while preserving prior replay", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await press(page, "Record");
  await press(page, "Send");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("drop-live")));
  await expect(page.getByRole("alert")).toContainText("could not reply");
  await expect(page.getByRole("button", { name: "Record" })).toHaveCount(0);
  await press(page, "Review answers");
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("1");
});
