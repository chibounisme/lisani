import { expect, type Page, test } from "@playwright/test";
import { begin, ready, reply } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";

async function record(page: Page, reading: string) {
  await page.evaluate((words) => sessionStorage.setItem("finalReading", words), reading);
  await press(page, "Start speaking");
  await press(page, "Send reply");
}

test("a stored legacy text preference uses only GPT-Live and skips transcript approval", async ({
  page,
}) => {
  await ready(page, { openai: "gpt-6-luna" });
  await press(page, "Start conversation");
  const enable = page.getByRole("switch", { name: "Use OpenAI" });
  await expect(enable).not.toBeChecked();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await enable.check();
  await press(page, "Done");
  await begin(page);
  await record(page, "Our risk-management plan");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send transcript" })).toHaveCount(0);
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "{}").model).toBe("gpt-live-1.2");
  expect(await stored(page, "conversationTurn")).toBe(JSON.stringify({ kind: "audio", id: 1 }));
  await press(page, "End conversation");
  await expect(page.getByText("Our risk-management plan")).toBeVisible();
  await expect(page.getByRole("group", { name: "Your answers" })).toHaveCount(0);
});

test("a discarded pending audio check cannot update the next recording", async ({ page }) => {
  await ready(page, {}, { delayed: "clipping" });
  await begin(page);
  await record(page, "This draft will be discarded");
  await expect(page.getByText("Checking audio…")).toBeVisible();
  await press(page, "Discard recording");
  await press(page, "Start speaking");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-analysis")));
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await stored(page, "conversationReplies")).toBe("1");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
});

test("hiding the review transcript leaves checkpoints and explicit save choices independent", async ({
  page,
}) => {
  await ready(page, {}, {}, false);
  await begin(page);
  await record(page, "I I would like to meet on Friday morning.");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  await press(page, "End conversation");
  await expect(page.getByText("I I would like to meet on Friday morning.")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Repeated sound or word/ })).toBeVisible();
  await press(page, "Timing and delivery");
  await expect(page.getByRole("button", { name: /Phrase 1/ })).toHaveCount(0);
  await press(page, "Finish");
  await expect(page.getByLabel("Keep answer text")).not.toBeChecked();
  expect(await stored(page, "conversationReplies")).toBe("3");
});

test("discarding a recording never resends the same question", async ({ page }) => {
  await ready(page);
  await begin(page);
  await press(page, "Start speaking");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: /Tuesday/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("1");
});

test("stopping as the seventh turn displaces a recording keeps six usable answers", async ({
  page,
}) => {
  test.slow();
  await ready(page, {}, { delayDiscard: true });
  await begin(page);
  for (let i = 1; i <= 7; i++) {
    await record(page, `Fictional response number ${i}`);
    if (i < 7) await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  }
  await press(page, "Stop reply");
  await page.evaluate(() => window.dispatchEvent(new Event("allow-discard")));
  await press(page, "Review my answers");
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
  await expect(page.getByRole("button", { name: "Review scene" })).toBeVisible();
  const saved = await page.evaluate(async () => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    return bridge.invoke("history", {});
  });
  expect(saved).toHaveLength(1);
  expect(saved[0]?.audioId).toBe(2);
  expect(saved[0]?.summary.followUp).toBe(false);
  expect(saved[0]?.summary.exercise).toBe("conversation-personal");
});
