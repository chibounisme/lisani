import { expect, type Page, test } from "@playwright/test";
import { begin, ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, stored } from "./features";

async function personal(page: Page) {
  await ready(page);
  await press(page, "End practice");
  await command(page, "rehearsal");
  await expect(page.getByLabel("What’s happening?")).toBeFocused();
}
test("one required field starts a conversation, with no extra confirmation screen", async ({
  page,
}) => {
  await personal(page);
  const start = page.getByRole("button", { name: "Start conversation" });
  await expect(start).toBeDisabled();
  await page.getByLabel("What’s happening?").fill("  Ask for a later deadline.  ");
  await expect(start).toBeEnabled();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(/API charges/)).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await begin(page);
  expect(JSON.parse((await stored(page, "sceneShared")) ?? "null")).toEqual({
    situation: "Ask for a later deadline.",
    listener: "The person I’m speaking to in this situation",
    goal: "Practise this conversation",
  });
  expect(await stored(page, "micStarts")).toBeNull();
  await press(page, "End conversation");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("deadline");
});

test("a secret in optional details blocks starting and the corrected scene stays private until Start", async ({
  page,
}) => {
  await personal(page);
  await page.getByLabel("What’s happening?").fill("My loan ends tomorrow");
  await page.getByText(/Listener and goal/).click();
  await page.getByLabel("Who’s listening?").fill("A librarian");
  await page.getByLabel("Your goal").fill("sk-fictional-key");
  await expect(page.getByRole("alert")).toContainText("Remove API keys");
  await expect(page.getByRole("button", { name: "Start conversation" })).toBeDisabled();
  await page.getByLabel("Your goal").fill("Renew my loan");
  expect(await stored(page, "sceneShared")).toBeNull();
  await begin(page);
  expect(await stored(page, "sceneShared")).toContain("A librarian");
  expect(await stored(page, "sceneShared")).toContain("Renew my loan");
  await page.getByRole("button", { name: /Change partner/ }).click();
  await expect(page.getByLabel("What’s happening?")).toHaveValue("My loan ends tomorrow");
  await press(page, "End practice");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("librarian");
});

test("choosing a partner in a rehearsal only changes the default on Start", async ({ page }) => {
  await openDesktop(page);
  await press(page, "New rehearsal");
  await page.getByRole("combobox", { name: "Conversation partner" }).selectOption("openai");
  await press(page, "Add key");
  await press(page, "End practice");
  await expect(page.getByRole("button", { name: "Set up AI partner" })).toBeVisible();
  await press(page, "Practice call");
  await page.getByRole("combobox", { name: "Conversation partner" }).selectOption("openai");
  await begin(page);
  await press(page, "End conversation");
  await expect(page.getByRole("button", { name: "OpenAI", exact: true })).toBeVisible();
});

test("a busy studio can be retried without falling back to a solo rehearsal", async ({ page }) => {
  await openDesktop(page);
  await page.evaluate(() => sessionStorage.setItem("refuseBegin", "1"));
  await press(page, "New rehearsal");
  await expect(page.getByRole("alert")).toContainText("Audio is busy");
  await page.evaluate(() => sessionStorage.removeItem("refuseBegin"));
  await press(page, "New rehearsal");
  await expect(page.getByLabel("What’s happening?")).toBeFocused();
  expect(await stored(page, "micStarts")).toBeNull();
});

test("review shows the goal in effect for each answer after switching partners", async ({
  page,
}) => {
  await personal(page);
  await page.getByLabel("What’s happening?").fill("Change an appointment.");
  for (const goal of ["Move to Thursday", "Confirm the time"]) {
    await page.getByText(/Listener and goal/).click();
    await page.getByLabel("Your goal").fill(goal);
    await begin(page);
    await press(page, "Type a reply");
    await page.getByLabel("Your reply").fill("Thursday at ten?");
    await press(page, "Send reply");
    await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
    if (goal === "Move to Thursday")
      await page.getByRole("button", { name: /Change partner/ }).click();
  }
  await press(page, "End conversation");
  await expect(page.getByText("Confirm the time")).toBeVisible();
  await press(page, "Answer 1");
  await expect(page.getByText("Move to Thursday")).toBeVisible();
  await expect(page.getByText("Confirm the time")).toHaveCount(0);
});
