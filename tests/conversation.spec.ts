import { expect, test } from "@playwright/test";
import { begin, openPracticeCall, ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, enlargeText, stored } from "./features";

test("a manual turn waits for Send reply and opens review on hangup", async ({ page }) => {
  await ready(page, {}, { speech: "unavailable" });
  await expect(page.getByRole("button", { name: "OpenAI settings", exact: true })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await begin(page);
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "conversationPreview")).toBe("no");
  await expect(page.getByRole("button", { name: "Type a reply" })).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await press(page, "Start speaking");
  await expect(page.getByRole("meter")).toBeVisible();
  await page.keyboard.press("Escape");
  expect(await stored(page, "conversationReplies")).toBe("1");
  await press(page, "Start speaking");
  await press(page, "Send reply");
  await expect(
    page.getByRole("heading", { name: "What time on Thursday works for you?" }),
  ).toBeVisible();
  expect(await stored(page, "conversationTurn")).toBe(JSON.stringify({ kind: "audio", id: 1 }));
  await expect(page.getByText("Timing and delivery")).toHaveCount(0);
  await press(page, "End conversation");
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await press(page, "Play answer");
  await press(page, "Finish");
  await press(page, "Save and finish");
  await press(page, "Progress");
  await expect(page.getByRole("button", { name: /Job interview/ })).toBeVisible();
});

test("a transcript can only be sent from a reviewed recording", async ({ page }) => {
  await ready(page, { openai: "gpt-6-luna" });
  await begin(page);
  await expect(page.getByRole("button", { name: "Type a reply" })).toHaveCount(0);
  await press(page, "Start speaking");
  await press(page, "Review transcript");
  await expect(page.getByRole("heading", { name: "Check your words" })).toBeVisible();
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  expect(await stored(page, "conversationReplies")).toBe("1");
  await press(page, "Discard recording");
  await page.evaluate(() => sessionStorage.setItem("finalReading", "Not Tuesday. Thursday."));
  await press(page, "Start speaking");
  await press(page, "Review transcript");
  await expect(page.getByText("Not Tuesday. Thursday.")).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("1");
  await press(page, "Send transcript");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  expect(await stored(page, "conversationTurn")).toBe(JSON.stringify({ kind: "audio", id: 2 }));
  await press(page, "End conversation");
  await expect(page.getByText("Not Tuesday. Thursday.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  await expect(page.getByText(/checkout is broken/)).toHaveCount(0);
});

test("GPT-6 Luna waits for transcript approval even with live captions turned off", async ({
  page,
}) => {
  await ready(page, { openai: "gpt-6-luna", language: "Arabic" }, {}, false);
  await begin(page);
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null")).toMatchObject({
    model: "gpt-6-luna",
    language: "English",
    voice: "system",
  });
  await expect(page.getByRole("button", { name: "Type a reply" })).toHaveCount(0);
  await press(page, "Start speaking");
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(page.getByRole("button", { name: "Hide live transcript" })).toHaveCount(0);
  await press(page, "Review transcript");
  await expect(page.getByText(/checkout is broken/)).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  expect(await stored(page, "conversationReplies")).toBe("1");
  await press(page, "Send transcript");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  expect(await stored(page, "conversationTurn")).toBe(JSON.stringify({ kind: "audio", id: 1 }));
});

test("denied microphone access leaves retry available without offering a typed answer", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await page.evaluate(() => sessionStorage.setItem("micDenied", "yes"));
  await press(page, "Start speaking");
  await expect(page.getByRole("alert")).toContainText("Allow microphone access");
  await expect(page.getByRole("button", { name: "Type a reply" })).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  expect(await stored(page, "conversationReplies")).toBe("1");
  await page.evaluate(() => sessionStorage.setItem("granted", "yes"));
  await press(page, "Start speaking");
  await press(page, "Send reply");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  expect(await stored(page, "conversationTurn")).toBe(JSON.stringify({ kind: "audio", id: 1 }));
});

test("stopping a streamed answer ignores late output and makes the next partner start clean", async ({
  page,
}) => {
  await ready(page);
  await page.evaluate(() => sessionStorage.setItem("conversationDelay", "speech"));
  await press(page, "Start conversation");
  await expect(page.getByText("Partner speaking…")).toBeVisible();
  await press(page, "Stop reply");
  await expect(page.getByRole("button", { name: "Start conversation" })).toBeEnabled();
  await page.evaluate(() => {
    sessionStorage.removeItem("conversationDelay");
    sessionStorage.setItem("conversationText", "Can you meet at four?");
  });
  await press(page, "Start conversation");
  await expect(page.getByRole("heading", { name: "Can you meet at four?" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
  await expect(page.getByRole("heading", { name: "Can you meet at four?" })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("2");
});

test("a failed opening keeps the selected model and never retries", async ({ page }) => {
  await ready(page, { openai: "gpt-realtime-2.1" });
  await page.evaluate(() => sessionStorage.setItem("conversationFailure", "opening"));
  await press(page, "Start conversation");
  await expect(page.getByRole("alert")).toContainText("could not reply");
  expect(await stored(page, "conversationReplies")).toBe("1");
  await press(page, "Back to setup");
  await press(page, "OpenAI settings");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Start conversation" })).toHaveCount(0);
  await expect(page.getByLabel("Conversation model")).toHaveValue("gpt-realtime-2.1");
  await press(page, "Done");
  await expect(page.getByRole("button", { name: "OpenAI settings" })).toBeFocused();
  expect(await stored(page, "conversationStarts")).toBe("1");
  await press(page, "End practice");
  expect(await stored(page, "studio")).toBe("idle");
});

test("Settings after a failed turn keeps the earlier recording available for review", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await page.evaluate(() => sessionStorage.setItem("conversationFailure", "reply"));
  await press(page, "Start speaking");
  await press(page, "Send reply");
  await expect(page.getByRole("alert")).toContainText("could not reply");
  await press(page, "Back to setup");
  const review = page.getByRole("button", { name: "Review my answers" });
  await expect(review).toBeVisible();
  await press(page, "OpenAI settings");
  await expect(review).toHaveCount(0);
  await expect(page.getByRole("button", { name: "End practice" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await review.click();
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("2");
});

test("a prepared scene keeps temporary settings and waits for a separate Start", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  await enlargeText(page);
  await openPracticeCall(page);
  await press(page, "Start conversation");
  const heading = page.getByRole("heading", { name: "Settings" });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport({ ratio: 1 });
  const setup = page.getByRole("region", { name: "Conversation partner" });
  await expect(setup).toBeVisible();
  await expect(page.getByRole("heading", { name: "Practice call" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start conversation" })).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await setup.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Add key");
  const model = page.getByLabel("Conversation model");
  await model.selectOption("gpt-realtime-2.1");
  await page.getByText(/Voice and practice/).click();
  await page.getByLabel("Partner language").selectOption("Arabic");
  expect(await page.getByRole("main").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(
    true,
  );
  await press(page, "Done");
  await expect(page.getByRole("button", { name: "OpenAI settings" })).toBeFocused();
  await press(page, "OpenAI settings");
  await expect(model).toHaveValue("gpt-realtime-2.1");
  await expect(page.getByText(/Voice and practice/)).toContainText("Arabic");
  await command(page, "quit");
  await expect(page.getByRole("dialog", { name: "Quit Lisani?" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(setup).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "OpenAI settings" })).toBeFocused();
  expect(await stored(page, "conversationStarts")).toBeNull();
  expect(await stored(page, "sceneShared")).toBeNull();
  await begin(page);
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null")).toMatchObject({
    model: "gpt-realtime-2.1",
    language: "Arabic",
  });
});

test("a silent take can be redone without sharing anything", async ({ page }) => {
  await ready(page);
  await begin(page);
  await page.evaluate(() => sessionStorage.setItem("noSpeech", "yes"));
  await press(page, "Start speaking");
  await press(page, "Send reply");
  await expect(page.getByRole("alert")).toContainText("Nothing sent");
  expect(await stored(page, "conversationReplies")).toBe("1");
  await page.evaluate(() => sessionStorage.removeItem("noSpeech"));
  await press(page, "Start speaking");
  await press(page, "Send reply");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
});
