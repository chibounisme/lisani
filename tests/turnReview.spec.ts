import { expect, test } from "@playwright/test";
import { begin, ready } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";
import { mockVoices, us } from "./voices";

const text = { openai: "gpt-6-luna" };
test("a pasted key never replaces a review answer or reaches a partner", async ({ page }) => {
  await ready(page);
  await begin(page);
  await press(page, "Type a reply");
  const input = page.getByLabel("Your reply");
  const send = page.getByRole("button", { name: "Send reply" });
  for (const key of [
    "sk-fictional-key",
    "prefixsk-or-v1-fictional",
    "AIzaFictional123",
    "AQ.fictional-key",
    "Bearer fictional-key",
  ]) {
    await input.fill(key);
    await expect(send).toBeDisabled();
    await expect(page.getByRole("alert")).toContainText("Remove API keys");
  }
  expect(await stored(page, "conversationReplies")).toBe("1");
  await input.fill("Our risk-management plan");
  await expect(send).toBeEnabled();
  await input.fill("Friday, please.");
  await send.click();
  await press(page, "End conversation");
  await expect(page.getByText("Friday, please.")).toBeVisible();
  await expect(page.getByText(/fictional/)).toHaveCount(0);
});

test("cancelling transcription ignores late words and discards only the draft", async ({
  page,
}) => {
  await ready(page, text, { delayed: "words" });
  await begin(page);
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(page.getByText("Checking audio…")).toBeVisible();
  await expect(page.getByRole("button", { name: "End conversation" })).toHaveCount(0);
  await press(page, "Discard recording");
  await press(page, "Type a reply");
  await page.getByLabel("Your reply").fill("Friday please");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await press(page, "Send reply");
  await press(page, "End conversation");
  await expect(page.getByText("Friday please")).toBeVisible();
  await expect(page.getByRole("button", { name: "Play answer" })).toHaveCount(0);
  expect(await stored(page, "conversationReplies")).toBe("2");
});

test("approved words are visible in review when English analysis is off", async ({ page }) => {
  await ready(page, text, {}, false);
  await begin(page);
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await page.getByLabel("Your reply").fill("I would like to meet on Friday.");
  await press(page, "Send reply");
  await press(page, "End conversation");
  await expect(page.getByText("I would like to meet on Friday.")).toBeVisible();
  await expect(page.getByText(/words per minute/i)).toHaveCount(0);
});

test("cancelling a typed or recorded answer never replays the same line", async ({ page }) => {
  await mockVoices(page, [us]);
  await ready(page, text);
  await page.clock.install();
  await begin(page);
  await expect.poll(() => stored(page, "utterances")).toBe("1");
  await press(page, "Type a reply");
  await press(page, "Cancel");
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
  await ready(page, {}, { delayDiscard: true });
  await begin(page);
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  for (let i = 2; i <= 7; i++) {
    await press(page, "Type a reply");
    await page.getByLabel("Your reply").fill(`Fictional response number ${i}`);
    await press(page, "Send reply");
  }
  await press(page, "Stop reply");
  await page.evaluate(() => window.dispatchEvent(new Event("allow-discard")));
  await press(page, "Review my answers");
  await expect(page.getByRole("group", { name: "Your answers" }).getByRole("button")).toHaveCount(
    6,
  );
  await expect(page.getByText("Fictional response number 7")).toBeVisible();
  await press(page, "Answer 1");
  await expect(page.getByText("Fictional response number 2")).toBeVisible();
  await expect(page.getByRole("button", { name: "Play answer" })).toHaveCount(0);
  expect(await stored(page, "conversationReplies")).toBe("7");
});

test("a new partner starts a distinct conversation and preserves only the selected answer", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  for (const number of [1, 2]) {
    await press(page, "Type a reply");
    await page.getByLabel("Your reply").fill("Would Friday work?");
    await press(page, "Send reply");
    if (number === 1) {
      await page.getByRole("button", { name: /Change partner/ }).click();
      await begin(page);
    }
  }
  await press(page, "End conversation");
  await press(page, "Finish");
  await expect(page.getByRole("button", { name: "Save and finish" })).toHaveCount(0);
  await page.getByLabel("Keep answer text").check();
  await press(page, "Save and finish");
  await expect(page.getByRole("button", { name: "New rehearsal" })).toBeVisible();
  const saved = await page.evaluate(async () => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    return bridge.invoke("history", {});
  });
  expect(saved[0]?.summary.followUp).toBe(false);
  expect(saved[0]?.summary.exercise).toBe("conversation-release");
});
