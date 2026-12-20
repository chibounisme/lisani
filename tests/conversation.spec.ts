import { expect, test } from "@playwright/test";
import { begin, hangUp, openRehearsal, ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, enlargeText, stored } from "./features";

test("a manual turn waits for Send reply and opens review on hangup", async ({ page }) => {
  await ready(page, {}, { speech: "unavailable" });
  const settings = page.getByRole("button", { name: "OpenAI settings", exact: true });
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
  await hangUp(page);
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await press(page, "Play answer");
  await press(page, "Finish");
  await press(page, "Save and finish");
  await press(page, "Progress");
  await expect(
    page.getByRole("button", { name: /Your rehearsal · AI conversation/ }),
  ).toBeVisible();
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
  await press(page, "Start speaking");
  expect(await stored(page, "conversationReplies")).toBe("1");
  await press(page, "Send reply");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  await hangUp(page);
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit transcript" })).toHaveCount(0);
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
  await expect(page.getByRole("button", { name: "Stop reply" })).toHaveCount(0);
  await hangUp(page);
  await openRehearsal(page);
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
  const phone = page.getByRole("button", { name: "Hang up" });
  await expect(page.getByRole("button", { name: "Back to setup" })).toHaveCount(0);
  await phone.click();
  await expect(page.getByRole("dialog")).toContainText("return to your scene");
  await press(page, "Cancel");
  await expect(phone).toBeFocused();
  await expect(page.getByRole("alert")).toContainText("could not reply");
  await hangUp(page);
  await expect(page.getByRole("button", { name: "Start conversation" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "OpenAI settings" })).toHaveCount(0);
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null")).toMatchObject({
    model: "gpt-live-1.2",
  });
  expect(await stored(page, "conversationStarts")).toBe("1");
  await press(page, "End practice");
  expect(await stored(page, "studio")).toBe("idle");
});

test("returning to the scene after a failed turn keeps the recording available for review", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await page.evaluate(() => sessionStorage.setItem("conversationFailure", "reply"));
  await press(page, "Start speaking");
  await press(page, "Send reply");
  await expect(page.getByRole("alert")).toContainText("could not reply");
  await hangUp(page);
  const review = page.getByRole("button", { name: "Review my answers" });
  await expect(review).toBeVisible();
  await expect(page.getByRole("button", { name: "OpenAI settings" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start conversation" })).toBeEnabled();
  await review.click();
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("2");
});

test("a personal scene keeps temporary settings and waits for a separate Start", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  await enlargeText(page);
  await openRehearsal(page);
  await press(page, "Start conversation");
  const heading = page.getByRole("heading", { name: "Settings" });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport({ ratio: 1 });
  const setup = page.getByRole("region", { name: "Conversation partner" });
  await expect(setup).toBeVisible();
  await expect(page.getByRole("heading", { name: "Who are you speaking to?" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start conversation" })).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await setup.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Add key");
  const model = page.getByText("GPT-Live 1.2", { exact: true });
  await expect(model).toBeVisible();
  await page.getByText(/Voice and practice/).click();
  await page.getByLabel("Partner language").selectOption("Arabic");
  expect(await page.getByRole("main").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(
    true,
  );
  await expect(page.getByText(/Voice and practice/)).toContainText("Arabic");
  await command(page, "quit");
  await expect(page.getByRole("dialog", { name: "Quit Lisani?" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(setup).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Start conversation" })).toBeFocused();
  await expect(page.getByRole("button", { name: "OpenAI settings" })).toHaveCount(0);
  expect(await stored(page, "conversationStarts")).toBeNull();
  expect(await stored(page, "sceneShared")).toBeNull();
  await begin(page);
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null")).toMatchObject({
    model: "gpt-live-1.2",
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

test("a disconnected Live session stops new turns while preserving prior replay", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await press(page, "Start speaking");
  await press(page, "Send reply");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("drop-live")));
  await expect(page.getByRole("alert")).toContainText("could not reply");
  await expect(page.getByRole("button", { name: "Start speaking" })).toHaveCount(0);
  await hangUp(page);
  await press(page, "Review my answers");
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("1");
});
