import { expect, type Page, test } from "@playwright/test";
import { begin, openRehearsal, ready, reply } from "./conversation";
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

test("Review scene waits for a single listener and explicit start", async ({ page }) => {
  const draft = await personal(page);
  const logo = page.getByRole("img", { name: "Lisani" });
  const icon = await logo.getAttribute("src");
  expect(icon).toContain("lisani");
  await draft.fill("  \n");
  await press(page, "Review scene");
  await expect(draft).toBeFocused();
  await draft.fill("  Ask my manager to extend the deadline by one day.  ");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(/API charges|OpenAI receives your scene/)).toHaveCount(0);
  expect(await stored(page, "conversationStarts")).toBeNull();
  await press(page, "Review scene");
  const who = page.getByLabel("Conversation partner");
  await who.clear();
  const start = page.getByRole("button", { name: "Start conversation" });
  await expect(start).toBeDisabled();
  await who.fill("My manager and my colleague");
  await expect(page.getByRole("alert")).toContainText("one person");
  await expect(start).toBeDisabled();
  await who.fill("my team");
  await expect(start).toBeDisabled();
  await who.fill("  My manager  ");
  expect(await stored(page, "sceneShared")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await begin(page);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(logo).toBeVisible();
  expect(await logo.getAttribute("src")).toBe(icon);
  await expect(page.getByRole("button", { name: "Start conversation" })).toHaveCount(0);
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(JSON.parse((await stored(page, "sceneShared")) ?? "null")).toEqual({
    listener: "My manager",
    situation: "Ask my manager to extend the deadline by one day.",
  });
  expect(await stored(page, "micStarts")).toBeNull();
  await press(page, "End conversation");
  await expect(draft).toHaveValue("");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("deadline");
});

test("a multiline rehearsal grows with its context and sends the whole draft", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  const draft = await personal(page);
  const height = () => draft.evaluate((field) => field.clientHeight);
  const emptyHeight = await height();
  const situation = [
    "I'm meeting with my manager.",
    "Our report is due on Thursday.",
    "I'm still waiting on two figures.",
    "I'd like to ask for one more day.",
  ].join("\n");
  await draft.fill(situation);
  expect(await height()).toBeGreaterThan(emptyHeight);
  const full = `${situation}\n${"Here is more background. ".repeat(20)}`.slice(0, 600);
  await draft.fill(full);
  await expect(page.getByRole("button", { name: "Review scene" })).toBeInViewport({ ratio: 1 });
  await press(page, "Review scene");
  await begin(page);
  expect(JSON.parse((await stored(page, "sceneShared")) ?? "null")).toEqual({
    situation: full,
    listener: "My manager",
  });
});

test("a secret blocks the whole prompt and cancelling an edit keeps the original scene", async ({
  page,
}) => {
  const draft = await personal(page);
  const situation = "My loan ends tomorrow.\nI need to ask the librarian to renew it.";
  await draft.fill(`${situation}\nsk-fictional-key`);
  await expect(page.getByRole("alert")).toContainText("Remove API keys");
  await expect(page.getByRole("button", { name: "Review scene" })).toBeDisabled();
  await draft.fill(situation);
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await stored(page, "sceneShared")).toBeNull();
  await press(page, "Review scene");
  await page.getByLabel("Conversation partner").fill("Librarian");
  await begin(page);
  await press(page, "OpenAI settings");
  await page.getByText("Review scene").click();
  await expect(page.getByRole("textbox")).toHaveCount(2);
  await expect(draft).toHaveValue(situation);
  await draft.fill("sk-fictional-key");
  await expect(page.getByRole("button", { name: "Start conversation" })).toBeDisabled();
  await draft.fill("A different conversation.");
  await press(page, "Cancel");
  await press(page, "OpenAI settings");
  await page.getByText("Review scene").click();
  await expect(draft).toHaveValue(situation);
  await press(page, "Cancel");
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(JSON.parse((await stored(page, "sceneShared")) ?? "null")).toEqual({
    situation,
    listener: "Librarian",
  });
  await press(page, "End conversation");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("librarian");
});

test("choosing a partner for a personal scene only changes the default on Start", async ({
  page,
}) => {
  await openDesktop(page);
  await openRehearsal(page);
  await press(page, "Set up AI partner");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Add key");
  await press(page, "Done");
  await press(page, "End practice");
  await press(page, "Settings");
  await press(page, "Providers");
  const enabled = page.getByRole("switch", { name: "Use OpenAI" });
  await expect(enabled).not.toBeChecked();
  await openRehearsal(page);
  await press(page, "Set up AI partner");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Done");
  await begin(page);
  await press(page, "End conversation");
  await press(page, "Settings");
  await press(page, "Providers");
  await expect(enabled).toBeChecked();
});

test("a busy studio keeps the draft and waits for an explicit retry", async ({ page }) => {
  const draft = await personal(page);
  await draft.fill("Can we meet at noon?");
  await page.evaluate(() => sessionStorage.setItem("refuseBegin", "1"));
  await press(page, "Review scene");
  await expect(page.getByRole("alert")).toContainText("Audio is busy");
  await expect(draft).toHaveValue("Can we meet at noon?");
  expect(await stored(page, "conversationStarts")).toBeNull();
  await page.evaluate(() => sessionStorage.removeItem("refuseBegin"));
  await press(page, "Review scene");
  await begin(page);
  expect(await stored(page, "sceneShared")).toContain("Can we meet at noon?");
  expect(await stored(page, "micStarts")).toBeNull();
});

test("review shows each prompt in effect when the answer was recorded", async ({ page }) => {
  const draft = await personal(page);
  const initial = "Ask the receptionist to move my appointment to Thursday.";
  const next = "Confirm the new time with my dentist.";
  await draft.fill(initial);
  await press(page, "Review scene");
  await page.getByLabel("Conversation partner").fill("Receptionist");
  await begin(page);
  await reply(page);
  await press(page, "OpenAI settings");
  await page.getByText("Review scene").click();
  await draft.fill(next);
  await page.getByLabel("Conversation partner").fill("Dentist");
  await press(page, "Start conversation");
  await reply(page);
  await press(page, "End conversation");
  await expect(page.getByText(next)).toBeVisible();
  await expect(page.getByText("Dentist", { exact: true })).toBeVisible();
  await expect(page.getByText(/Your scene ·/)).toContainText(next);
  await expect(page.getByRole("region", { name: "Partner feedback" })).toContainText("Partly");
  await press(page, "Answer 1");
  await expect(page.getByText(initial)).toBeVisible();
  await expect(page.getByText("Receptionist", { exact: true })).toBeVisible();
  await expect(page.getByText(next)).toHaveCount(0);
});
