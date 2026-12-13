import { expect, test } from "@playwright/test";
import { begin, ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, stored } from "./features";

test("a manual turn keeps the mic local, waits for Done and leaves coaching until review", async ({
  page,
}) => {
  await ready(page, {}, { model: "missing" });
  await expect(page.getByText(/OpenAI receives your scene/)).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await begin(page);
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "conversationPreview")).toBe("no");
  await press(page, "Start speaking");
  await expect(page.getByRole("meter")).toBeVisible();
  await press(page, "Cancel recording");
  expect(await stored(page, "conversationReplies")).toBe("1");
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(
    page.getByRole("heading", { name: "What time on Thursday works for you?" }),
  ).toBeVisible();
  expect(await stored(page, "conversationTurn")).toBe(JSON.stringify({ kind: "audio", id: 1 }));
  expect(await stored(page, "request_coaching")).toBeNull();
  await expect(page.getByText("Timing and delivery")).toHaveCount(0);
  await press(page, "End conversation");
  await expect(page.getByRole("heading", { name: "Review your conversation" })).toBeVisible();
  await press(page, "Play answer");
  await press(page, "Finish");
  await press(page, "Save and finish");
  await press(page, "Progress");
  await expect(page.getByRole("button", { name: /Ship or wait/ })).toBeVisible();
});

test("Gemini can wait for more words without opening the microphone or restarting", async ({
  page,
}) => {
  await ready(page);
  await page.getByLabel("Conversation partner", { exact: true }).selectOption("gemini");
  await press(page, "Use key until I quit");
  await page.getByRole("checkbox", { name: /18 or older/ }).check();
  await begin(page);
  await page.evaluate(() => {
    sessionStorage.setItem("conversationText", "");
    sessionStorage.setItem("conversationSilent", "yes");
  });
  await press(page, "Type a reply");
  await page.getByLabel("Your reply").fill("I was thinking…");
  await press(page, "Send reply");
  await expect(page.getByRole("heading", { name: "Continue when you’re ready" })).toBeVisible();
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "conversationReplies")).toBe("2");
  await page.evaluate(() => {
    sessionStorage.removeItem("conversationText");
    sessionStorage.removeItem("conversationSilent");
  });
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("3");
});

test("switching from OpenAI starts a fresh local conversation and sends no past answers", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await press(page, "Type a reply");
  await page.getByLabel("Your reply").fill("I can’t do Thursday. How about Friday?");
  await press(page, "Send reply");
  await press(page, "Change partner");
  await page.evaluate(() => sessionStorage.setItem("localVoice", "installed"));
  await page.getByLabel("Conversation partner").selectOption("local");
  await expect(page.getByText(/Speech and replies stay/)).toBeVisible();
  expect(await stored(page, "conversationEnds")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("2");
  await begin(page);
  expect(await stored(page, "conversationStarts")).toBe("2");
  expect(await stored(page, "conversationTurn")).toBe(JSON.stringify({ kind: "opening" }));
  const setup = JSON.parse((await stored(page, "conversationSetup")) ?? "{}");
  expect(setup.model).toBe("lfm3-audio-2b");
  expect(setup.revision).toBeUndefined();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("Friday?");
});

test("text model only receives words the speaker accepts", async ({ page }) => {
  await ready(page, { openai: "gpt-6-luna" });
  await begin(page);
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  const input = page.getByLabel("Your reply");
  await expect(input).toHaveValue(/checkout is broken/);
  expect(await stored(page, "conversationReplies")).toBe("1");
  await input.fill("Tuesday works. Actually, Thursday.");
  await press(page, "Send reply");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  expect(await stored(page, "conversationTurn")).toBe(
    JSON.stringify({ kind: "text", text: "Tuesday works. Actually, Thursday." }),
  );
  await press(page, "End conversation");
  await expect(page.getByText("Tuesday works. Actually, Thursday.")).toBeVisible();
  await expect(page.getByText(/checkout is broken/)).toHaveCount(0);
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

test("an unreachable partner neither retries nor selects another provider", async ({ page }) => {
  await ready(page);
  await page.evaluate(() => sessionStorage.setItem("conversationFailure", "opening"));
  await press(page, "Start conversation");
  await expect(page.getByRole("alert")).toContainText("could not reply");
  expect(await stored(page, "conversationReplies")).toBe("1");
  expect(await stored(page, "local_voice_status")).toBeNull();
  await press(page, "Set up a new conversation");
  await expect(page.getByLabel("Conversation partner")).toHaveValue("openai");
  await press(page, "End practice");
  expect(await stored(page, "studio")).toBe("idle");
});

test("a silent take can be redone without sharing anything", async ({ page }) => {
  await ready(page);
  await begin(page);
  await page.evaluate(() => sessionStorage.setItem("noSpeech", "yes"));
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(page.getByRole("alert")).toContainText("Nothing sent");
  expect(await stored(page, "conversationReplies")).toBe("1");
  await page.evaluate(() => sessionStorage.removeItem("noSpeech"));
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
});

test("a custom scene is previewed once and never saved as a preference", async ({ page }) => {
  await ready(page);
  await press(page, "End practice");
  await command(page, "rehearsal");
  await page.getByLabel("What’s happening?").fill("An overdue book");
  await page.getByLabel("Who’s listening?").fill("A librarian");
  await page.getByLabel("What do you want to happen?").fill("Extend the loan");
  await press(page, "Begin rehearsal");
  await expect(page.getByText("A librarian")).toBeVisible();
  await expect(page.getByText("Extend the loan")).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await begin(page);
  await page.reload();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("librarian");
  await press(page, "Practice");
  for (const title of ["Job interview", "A difference of opinion", "A difficult conversation"]) {
    await press(page, title);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await press(page, "End practice");
  }
  await press(page, "Guided practice");
  await press(page, "Practice call");
  await expect(page.getByRole("button", { name: "Start conversation" })).toBeEnabled();
});

test("Today prioritizes spoken practice until the speaker switches back to solo", async ({
  page,
}) => {
  await openDesktop(page, { firstRun: true });
  const partner = page.getByRole("combobox", { name: "Conversation partner", exact: true });
  await partner.selectOption("openai");
  await press(page, "Use key until I quit");
  await press(page, "Finish setup");
  await expect(page.getByRole("button", { name: "Quick breath" })).toHaveCount(0);
  await press(page, "New rehearsal");
  await expect(page.getByLabel("Who’s listening?")).toBeVisible();
  await press(page, "Cancel");
  await press(page, "Practice call");
  await expect(page.getByText("A dental receptionist")).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await begin(page);
  await press(page, "End conversation");
  await press(page, "Partner · OpenAI");
  await partner.selectOption("off");
  await press(page, "Done");
  await expect(page.getByRole("button", { name: "Quick breath" })).toBeVisible();
  await press(page, "Start practice");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("1");
});
