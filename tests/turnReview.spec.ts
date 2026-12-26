import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, ready, reply, retryWithoutFeedback, signalReply } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";

async function setReading(page: Page, reading: string) {
  await page.evaluate((words) => sessionStorage.setItem("finalReading", words), reading);
}

test("switching from text to live audio requires explicit consent before any sharing", async ({
  page,
}) => {
  await ready(page, { openai: "gpt-6-luna" });
  await press(page, "Start");
  await expect(page.getByRole("dialog", { name: "Connect to OpenAI" })).toBeVisible();
  await expect(page.getByText(/stream audio while you’re unmuted/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect", exact: true })).toBeEnabled();
  await expect(page.getByLabel("Conversation model")).toHaveCount(0);
  await expect(page.getByText("Allow English speech recognition")).toHaveCount(0);
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "sceneShared")).toBeNull();
  expect(await stored(page, "provider_status")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await press(page, "Connect");
  await begin(page);
  expect(await stored(page, "speechPrompt")).toBeNull();
  await setReading(page, "Our risk-management plan");
  await reply(page);
  await expect(page.getByRole("button", { name: "Send transcript" })).toHaveCount(0);
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "{}").model).toBe("gpt-live-1.2");
  expect(await stored(page, "conversationTurn")).toBe(JSON.stringify({ kind: "audio", id: 1 }));
  await hangUp(page);
  await press(page, "Answers");
  await expect(page.getByText("Our risk-management plan")).toBeVisible();
  await expect(page.getByRole("group", { name: "Your answers" })).toHaveCount(0);
});

test("a pending audio check pauses listening and a clipped answer leaves the mic muted", async ({
  page,
}) => {
  await ready(page, {}, { delayed: "clipping" });
  await begin(page);
  await signalReply(page);
  await expect(page.getByText("Checking audio…")).toBeVisible();
  await expect(page.getByRole("button", { name: "End call" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Discard" })).toHaveCount(0);
  await expect(page.getByRole("meter")).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await expect(page.getByRole("alert")).toContainText("microphone limit");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  await expect(page.getByRole("meter")).toHaveCount(0);
  await press(page, "Unmute");
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("review shows the transcript and checkpoints without opting in to save the text", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await setReading(page, "I I would like to meet on Friday morning.");
  await reply(page);
  await hangUp(page);
  await press(page, "Answers");
  await expect(page.getByText("I I would like to meet on Friday morning.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Repeated sound or word/ })).toBeVisible();
  await press(page, "Speech analysis");
  await expect(page.getByRole("button", { name: /Phrase 1/ })).toHaveCount(0);
  await press(page, "Finish");
  await expect(page.getByLabel("Transcript")).not.toBeChecked();
  expect(await stored(page, "conversationReplies")).toBe("3");
});

test("muting the microphone never resends the same question", async ({ page }) => {
  await ready(page);
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: /Tuesday/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Unmute" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("stopping as the seventh turn displaces a recording keeps six usable answers", async ({
  page,
}) => {
  test.slow();
  await ready(page, {}, { delayDiscard: true });
  await begin(page);
  for (let i = 1; i <= 6; i++) {
    await setReading(page, `Fictional response number ${i}`);
    await reply(page);
  }
  await setReading(page, "Fictional response number 7");
  await signalReply(page);
  await expect(page.getByText("Waiting for a reply…")).toBeVisible();
  await hangUp(page);
  await page.evaluate(() => window.dispatchEvent(new Event("allow-discard")));
  await expect(page.getByRole("group", { name: "Your answers" }).getByRole("button")).toHaveCount(
    6,
  );
  await expect(page.getByText("Fictional response number 7")).toHaveCount(0);
  await expect(page.getByText(/excluded from the conversation measurements/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Whole conversation" })).toContainText(
    "6 answers · 5 available to replay",
  );
  await press(page, "Answer 2");
  await expect(page.getByText("Fictional response number 2")).toBeVisible();
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("7");
});

test("retrying starts a distinct conversation and preserves only the selected answer", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await retryWithoutFeedback(page);
  await reply(page);
  await hangUp(page);
  await press(page, "Finish");
  await page.getByRole("combobox", { name: "Recordings" }).selectOption("one");
  await page.getByLabel("Transcript").check();
  await press(page, "Save");
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
  const saved = await page.evaluate(async () => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    return bridge.invoke("history", {});
  });
  expect(saved).toHaveLength(1);
  expect(saved[0]?.audioId).toBe(2);
  expect(saved[0]?.summary.followUp).toBe(false);
  expect(saved[0]?.summary.exercise).toBe("conversation-personal");
});
