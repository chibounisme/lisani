import { expect, type Page, test } from "@playwright/test";
import { begin, ready, reply } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";
import { mockVoices, us } from "./voices";

const text = { openai: "gpt-6-luna" };

async function record(page: Page, reading: string) {
  await page.evaluate((words) => sessionStorage.setItem("finalReading", words), reading);
  await press(page, "Start speaking");
  await press(page, "Review transcript");
}

test("a key in a transcript never reaches the partner or review", async ({ page }) => {
  await ready(page, text);
  await begin(page);
  for (const key of [
    "sk-fictional-key",
    "prefixsk-or-v1-fictional",
    "AIzaFictional123",
    "AQ.fictional-key",
    "Bearer fictional-key",
  ]) {
    await record(page, key);
    await expect(page.getByRole("alert")).toContainText("Nothing sent");
    await expect(page.getByRole("button", { name: "Send transcript" })).toHaveCount(0);
  }
  expect(await stored(page, "conversationReplies")).toBe("1");
  await record(page, "Our risk-management plan");
  await press(page, "Send transcript");
  await press(page, "End conversation");
  await expect(page.getByText("Our risk-management plan")).toBeVisible();
  await expect(page.getByRole("group", { name: "Your answers" })).toHaveCount(0);
  await expect(page.getByText(/fictional/)).toHaveCount(0);
});

for (const transcript of ["empty", "unavailable"] as const) {
  test(`an ${transcript} transcript requires another recording`, async ({ page }) => {
    await ready(page, text, { transcript });
    await begin(page);
    await press(page, "Start speaking");
    await press(page, "Review transcript");
    await expect(page.getByRole("alert")).toContainText("Nothing sent");
    await expect(page.getByRole("button", { name: "Start speaking" })).toBeEnabled();
    await expect(page.getByRole("textbox")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Send transcript" })).toHaveCount(0);
    expect(await stored(page, "conversationReplies")).toBe("1");
  });
}

test("cancelling transcription ignores late words and discards only the draft", async ({
  page,
}) => {
  await ready(page, text, { delayed: "words" });
  await begin(page);
  await press(page, "Start speaking");
  await press(page, "Review transcript");
  await expect(page.getByText("Checking audio…")).toBeVisible();
  await expect(page.getByRole("button", { name: "End conversation" })).toHaveCount(0);
  await press(page, "Discard recording");
  await press(page, "Start speaking");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await expect(page.getByRole("meter")).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("finalReading", "Friday please"));
  await press(page, "Review transcript");
  await expect(page.getByText("Checking audio…")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await expect(page.getByText("Friday please")).toBeVisible();
  await press(page, "Send transcript");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  expect(await stored(page, "conversationTurn")).toBe(JSON.stringify({ kind: "audio", id: 2 }));
  await press(page, "End conversation");
  await expect(page.getByText("Friday please")).toBeVisible();
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("3");
});

test("approved words stay editable in review when captions are off", async ({ page }) => {
  await ready(page, text, {}, false);
  await begin(page);
  await record(page, "I would like to meet on Friday morning.");
  await press(page, "Send transcript");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  await press(page, "End conversation");
  await expect(page.getByText("I would like to meet on Friday morning.")).toBeVisible();
  await press(page, "Timing and delivery");
  await expect(page.getByText("Overall pace")).toBeVisible();
  await expect(page.getByRole("button", { name: /Phrase 1/ })).toBeVisible();
  await press(page, "Edit transcript");
  await page.getByLabel("What you said").clear();
  await press(page, "Use correction");
  await press(page, "Enter what you said");
  await page.getByLabel("What you said").fill("Friday afternoon.");
  await press(page, "Use correction");
  await expect(page.getByText("Friday afternoon.")).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("3");
});

test("discarding a transcript or recording never replays the same line", async ({ page }) => {
  await mockVoices(page, [us]);
  await ready(page, text);
  await page.clock.install();
  await begin(page);
  await expect.poll(() => stored(page, "utterances")).toBe("1");
  await record(page, "Could I check again?");
  await expect(page.getByRole("heading", { name: "Check your words" })).toBeVisible();
  await press(page, "Discard recording");
  await press(page, "Start speaking");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Read aloud" })).toBeVisible();
  await page.clock.runFor(400);
  expect(await stored(page, "utterances")).toBe("1");
  await press(page, "Read aloud");
  await expect.poll(() => stored(page, "utterances")).toBe("2");
});

test("stopping as the seventh turn displaces a recording keeps six usable answers", async ({
  page,
}) => {
  await ready(page, text, { delayDiscard: true });
  await begin(page);
  for (let i = 1; i <= 7; i++) {
    await record(page, `Fictional response number ${i}`);
    await press(page, "Send transcript");
  }
  await press(page, "Stop reply");
  await page.evaluate(() => window.dispatchEvent(new Event("allow-discard")));
  await press(page, "Review my answers");
  await expect(page.getByRole("group", { name: "Your answers" }).getByRole("button")).toHaveCount(
    6,
  );
  await expect(page.getByText("Fictional response number 7")).toBeVisible();
  await expect(page.getByText(/excluded from the conversation measurements/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Whole conversation" })).toContainText(
    "6 answers · 5 available to replay",
  );
  await press(page, "Answer 2");
  await expect(page.getByText("Fictional response number 2")).toBeVisible();
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("7");
});

test("a new partner starts a distinct conversation and preserves only the selected answer", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await page.getByRole("button", { name: "OpenAI settings" }).click();
  await begin(page);
  await reply(page);
  await press(page, "End conversation");
  await press(page, "Finish");
  await page.getByLabel("Keep this recording").check();
  await page.getByLabel("Keep answer text").check();
  await press(page, "Save and finish");
  await expect(page.getByRole("button", { name: "New rehearsal" })).toBeVisible();
  const saved = await page.evaluate(async () => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    return bridge.invoke("history", {});
  });
  expect(saved).toHaveLength(1);
  expect(saved[0]?.audioId).toBe(2);
  expect(saved[0]?.summary.followUp).toBe(false);
  expect(saved[0]?.summary.exercise).toBe("conversation-interview");
});
