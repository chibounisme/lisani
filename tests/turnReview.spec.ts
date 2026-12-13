import { expect, test } from "@playwright/test";
import { begin, ready } from "./conversation";
import { press } from "./desktop";
import { command, stored } from "./features";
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

test("personal scene keeps a suspected key editable before starting", async ({ page }) => {
  await ready(page);
  await press(page, "End practice");
  await command(page, "rehearsal");
  await page.getByLabel("What’s happening?").fill("sk-fictional-key");
  await page.getByLabel("Who’s listening?").fill("A librarian");
  await page.getByLabel("What do you want to happen?").fill("Renew my loan");
  await expect(page.getByRole("button", { name: "Begin rehearsal" })).toBeDisabled();
  await expect(page.getByRole("alert")).toContainText("Remove API keys");
  await page.getByLabel("What’s happening?").fill("An overdue book");
  await press(page, "Begin rehearsal");
  await begin(page);
});

test("cancelling transcription ignores late words and discards only the draft", async ({
  page,
}) => {
  await ready(page, text, { delayed: "words" });
  await begin(page);
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(page.getByText("Checking your recording…")).toBeVisible();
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

test("approved words stay available without pace in review and history when English is off", async ({
  page,
}) => {
  await ready(page, text, {}, false);
  await begin(page);
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  const reply = "I would like to meet on Friday after lunch.";
  await page.getByLabel("Your reply").fill(reply);
  await press(page, "Send reply");
  await press(page, "End conversation");
  await expect(page.getByText(reply)).toBeVisible();
  await press(page, "Timing and delivery");
  await expect(page.getByText("13.2 s")).toBeVisible();
  await expect(page.getByText(/wpm/)).toHaveCount(0);
  await press(page, "Finish");
  await page.getByLabel("Keep the text of this answer").check();
  await press(page, "Save and finish");
  await press(page, "Progress");
  await page.getByRole("button", { name: /Ship or wait\?/ }).click();
  await expect(page.getByText(reply)).toBeVisible();
  await page.getByText("Measurements", { exact: true }).click();
  await expect(page.getByText("13.2 s")).toBeVisible();
  await expect(page.getByText(/wpm/)).toHaveCount(0);
});

test("cancelling a typed or recorded answer never replays the same line", async ({ page }) => {
  await ready(page, text);
  await page.clock.install();
  await begin(page);
  await expect.poll(() => stored(page, "utterances")).toBe("1");
  await press(page, "Type a reply");
  await press(page, "Cancel");
  await press(page, "Start speaking");
  await press(page, "Cancel recording");
  await expect(page.getByRole("button", { name: "Read aloud" })).toBeVisible();
  await page.clock.runFor(400);
  expect(await stored(page, "utterances")).toBe("1");
  await press(page, "Read aloud");
  await expect.poll(() => stored(page, "utterances")).toBe("2");
});

test("a local text-only reply offers manual reading without switching providers", async ({
  page,
}) => {
  await mockVoices(page, [us]);
  await ready(page);
  await page.evaluate(() => {
    sessionStorage.setItem("localVoice", "installed");
    sessionStorage.setItem("conversationSilent", "yes");
  });
  await page.getByLabel("Conversation partner").selectOption("local");
  await begin(page);
  await expect(page.getByText(/sent text without audio/)).toBeVisible();
  expect(await stored(page, "utterances")).toBeNull();
  await press(page, "Read aloud");
  await expect.poll(() => stored(page, "utterances")).toBe("1");
  await press(page, "Type a reply");
  await page.getByLabel("Your reply").fill("Friday, please.");
  await press(page, "Send reply");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("2");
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

test("a new partner’s opening stays out of comparisons with the solo question", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await press(page, "Type a reply");
  await page.getByLabel("Your reply").fill("Would Friday work?");
  await press(page, "Send reply");
  await press(page, "Change partner");
  await page.evaluate(() => sessionStorage.setItem("localVoice", "installed"));
  const partner = page.getByRole("combobox", { name: "Conversation partner", exact: true });
  await partner.selectOption("local");
  await begin(page);
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await press(page, "End conversation");
  await press(page, "Finish");
  await press(page, "Save and finish");
  await press(page, "Partner · On this device");
  await partner.selectOption("off");
  await press(page, "Done");
  for (let i = 0; i < 2; i++) {
    await press(page, "Start practice");
    await press(page, "Start speaking");
    await press(page, "Done speaking");
    await press(page, "Finish");
    await press(page, "Save and finish");
  }
  await press(page, "Progress");
  await expect(page.getByRole("button", { name: /Ship or wait\?/ })).toHaveCount(3);
  await expect(page.getByText(/Follow-up/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Compare answers" })).toHaveCount(0);
});
