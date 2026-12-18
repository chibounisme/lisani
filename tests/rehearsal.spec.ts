import { expect, type Page, test } from "@playwright/test";
import { begin, ready, reply } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, stored } from "./features";

async function personal(page: Page) {
  await ready(page);
  await press(page, "End practice");
  await command(page, "rehearsal");
  const draft = page.getByRole("textbox", { name: "What do you want to say?" });
  await expect(draft).toBeFocused();
  return draft;
}

test("Start rehearsing sends one scene from Today with no intervening setup", async ({ page }) => {
  const draft = await personal(page);
  const logo = page.getByRole("img", { name: "Lisani" });
  const icon = await logo.getAttribute("src");
  expect(icon).toContain("lisani");
  await press(page, "Start rehearsing");
  await expect(draft).toBeFocused();
  await draft.fill("  Ask for a later deadline.  ");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(/API charges|OpenAI receives your scene/)).toHaveCount(0);
  expect(await stored(page, "conversationStarts")).toBeNull();
  await press(page, "Start rehearsing");
  await expect(page.getByRole("heading", { name: "Does Tuesday work for you?" })).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(logo).toBeVisible();
  expect(await logo.getAttribute("src")).toBe(icon);
  await expect(page.getByRole("button", { name: "Start conversation" })).toHaveCount(0);
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(JSON.parse((await stored(page, "sceneShared")) ?? "null")).toEqual({
    situation: "Ask for a later deadline.",
    listener: "The person I’m speaking to in this situation",
    goal: "Practise this conversation",
  });
  expect(await stored(page, "micStarts")).toBeNull();
  await press(page, "End conversation");
  await expect(draft).toHaveValue("");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("deadline");
});

test("a secret in optional details blocks starting and the corrected scene stays private until Start", async ({
  page,
}) => {
  const draft = await personal(page);
  await draft.fill("My loan ends tomorrow");
  await press(page, "Listener and goal");
  await page.getByLabel("Who’s listening?").fill("A librarian");
  await page.getByLabel("Your goal").fill("sk-fictional-key");
  await expect(page.getByRole("alert")).toContainText("Remove API keys");
  await expect(page.getByRole("button", { name: "Start rehearsing" })).toBeDisabled();
  await page.getByLabel("Your goal").fill("Renew my loan");
  const done = page.getByRole("button", { name: "Done", exact: true });
  const fieldsEnd = await page
    .getByLabel("Your goal")
    .evaluate((el) => el.getBoundingClientRect().bottom);
  expect(await done.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThan(fieldsEnd);
  await done.press("Enter");
  await expect(page.getByRole("button", { name: "Listener and goal" })).toBeFocused();
  await press(page, "OpenAI settings");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(draft).toBeFocused();
  await expect(draft).toHaveValue("My loan ends tomorrow");
  expect(await stored(page, "sceneShared")).toBeNull();
  await press(page, "Start rehearsing");
  await expect(page.getByRole("button", { name: "OpenAI settings" })).toBeVisible();
  expect(await stored(page, "sceneShared")).toContain("A librarian");
  expect(await stored(page, "sceneShared")).toContain("Renew my loan");
  await page.getByRole("button", { name: "OpenAI settings" }).click();
  await page.getByText("Review scene").click();
  await expect(draft).toHaveValue("My loan ends tomorrow");
  await press(page, "Cancel");
  await press(page, "End conversation");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("librarian");
});

test("choosing a partner for a prepared scene only changes the default on Start", async ({
  page,
}) => {
  await openDesktop(page);
  await press(page, "Practice call");
  await press(page, "Set up AI partner");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Add key");
  await press(page, "Done");
  await press(page, "End practice");
  await expect(page.getByRole("button", { name: "Set up AI partner" })).toBeVisible();
  await press(page, "Practice call");
  await press(page, "Set up AI partner");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Done");
  await begin(page);
  await press(page, "End conversation");
  await expect(page.getByRole("button", { name: "OpenAI settings" })).toBeVisible();
});

test("a busy studio keeps the draft and waits for an explicit retry", async ({ page }) => {
  const draft = await personal(page);
  await draft.fill("Can we meet at noon?");
  await page.evaluate(() => sessionStorage.setItem("refuseBegin", "1"));
  await press(page, "Start rehearsing");
  await expect(page.getByRole("alert")).toContainText("Audio is busy");
  await expect(draft).toHaveValue("Can we meet at noon?");
  expect(await stored(page, "conversationStarts")).toBeNull();
  await page.evaluate(() => sessionStorage.removeItem("refuseBegin"));
  await press(page, "Start rehearsing");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
  expect(await stored(page, "sceneShared")).toContain("Can we meet at noon?");
  expect(await stored(page, "micStarts")).toBeNull();
});

test("review shows the goal in effect for each answer after switching partners", async ({
  page,
}) => {
  const draft = await personal(page);
  await draft.fill("Change an appointment.");
  for (const goal of ["Move to Thursday", "Confirm the time"]) {
    const first = goal === "Move to Thursday";
    if (first) await press(page, "Listener and goal");
    else {
      await page.getByRole("button", { name: "OpenAI settings" }).click();
      await page.getByText("Review scene").click();
    }
    await page.getByLabel("Your goal").fill(goal);
    if (first) await press(page, "Done");
    await press(page, first ? "Start rehearsing" : "Start conversation");
    await reply(page);
  }
  await press(page, "End conversation");
  await expect(page.getByText("Confirm the time")).toBeVisible();
  await press(page, "Answer 1");
  await expect(page.getByText("Move to Thursday")).toBeVisible();
  await expect(page.getByText("Confirm the time")).toHaveCount(0);
});
