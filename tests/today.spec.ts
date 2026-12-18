import { expect, test } from "@playwright/test";
import { begin, ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, stored } from "./features";
import { mockVoices, uk, us } from "./voices";

const question = "What do you want to say?";

test("a missing partner opens a popup, and Enter in a draft never submits it", async ({ page }) => {
  await openDesktop(page, { denied: true });
  const draft = page.getByRole("textbox", { name: question });
  await draft.fill("Move the meeting.");
  await draft.press("Enter");
  await page.keyboard.insertText("Ask for Friday.");
  await expect(draft).toHaveValue("Move the meeting.\nAsk for Friday.");
  await press(page, "Start rehearsing");
  const popup = page.getByRole("region", { name: "Conversation partner" });
  await expect(popup).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await press(page, "OpenAI");
  await press(page, "Add key");
  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await expect(page.getByRole("button", { name: "OpenAI", exact: true })).toBeFocused();
  await expect(draft).toHaveValue("Move the meeting.\nAsk for Friday.");
  expect(await stored(page, "studio")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBeNull();
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("Friday");
  await press(page, "Start rehearsing");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(draft).toHaveValue("");
});

test("the provider popup leaves the draft visible when there is room below it", async ({
  page,
}) => {
  await ready(page);
  await press(page, "End practice");
  await press(page, "Today");
  await press(page, "OpenAI");
  const panel = page.getByRole("region", { name: "Conversation partner" });
  await expect(panel).toBeInViewport({ ratio: 1 });
  const draft = await page.getByRole("textbox", { name: question }).boundingBox();
  expect((await panel.boundingBox())?.y).toBeGreaterThan((draft?.y ?? 0) + (draft?.height ?? 0));
  await page.setViewportSize({ width: 760, height: 580 });
  await expect(panel).toBeInViewport({ ratio: 1 });
  await expect(panel.getByRole("button", { name: "Done" })).toBeInViewport({ ratio: 1 });
});

test("a practice call leaves the draft on Today and shares only the prepared scene", async ({
  page,
}) => {
  await ready(page);
  await press(page, "End practice");
  await press(page, "Today");
  const draft = page.getByRole("textbox", { name: question });
  const text = "I need to ask my neighbour for a favour.";
  await draft.fill(text);
  await press(page, "Practice call");
  await begin(page);
  const scene = await stored(page, "sceneShared");
  expect(scene).toContain("dental receptionist");
  expect(scene).not.toContain(text);
  await press(page, "End conversation");
  await expect(draft).toHaveValue(text);
});

test("a break or a lost connection preserves the draft for the New Rehearsal command", async ({
  page,
  context,
}) => {
  await openDesktop(page);
  const draft = page.getByRole("textbox", { name: question });
  const text = "I need to return a library book.";
  await draft.fill(text);
  await context.setOffline(true);
  await expect(draft).toHaveCount(0);
  await press(page, "Quick breath");
  await press(page, "Done");
  await context.setOffline(false);
  await expect(draft).toHaveValue(text);
  expect(await stored(page, "studio")).toBeNull();
  await command(page, "rehearsal");
  await expect(draft).toBeFocused();
  await expect(draft).toHaveValue(text);
  expect(await stored(page, "sceneShared")).toBeNull();
});

test("the waves move only on Today and pause while writing or choosing a partner", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference", contrast: "no-preference" });
  await openDesktop(page);
  const backdrop = page.locator(".waves");
  const motion = () =>
    backdrop.evaluate((el) => el.getAnimations({ subtree: true }).map((a) => a.playState));
  await expect(backdrop).toHaveAttribute("aria-hidden", "true");
  await expect(backdrop).toHaveCSS("pointer-events", "none");
  await expect.poll(motion).toEqual(["running", "running"]);
  await page.getByRole("textbox", { name: question }).focus();
  await expect.poll(motion).toEqual(["paused", "paused"]);
  await press(page, "Set up AI partner");
  await expect.poll(motion).toEqual(["paused", "paused"]);
  await press(page, "Done");
  await expect.poll(motion).toEqual(["running", "running"]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(motion).toEqual([]);
  await expect(backdrop).toBeVisible();
  await page.emulateMedia({ contrast: "more" });
  await expect(backdrop).toBeHidden();
  await press(page, "Practice");
  await page.emulateMedia({ reducedMotion: "no-preference", contrast: "no-preference" });
  await expect(backdrop).toBeVisible();
  await expect.poll(motion).toEqual([]);
  await press(page, "Today");
  await expect.poll(motion).toEqual(["running", "running"]);
});

test("hiding waves keeps the gradient and survives a restart without saving the draft", async ({
  page,
}) => {
  await openDesktop(page);
  const draft = page.getByRole("textbox", { name: question });
  await draft.fill("Ask for an extension.");
  await press(page, "Settings");
  await page.getByRole("switch", { name: "Show background waves" }).uncheck();
  await expect(page.locator(".waves")).toHaveCount(0);
  await press(page, "Today");
  await expect(draft).toHaveValue("Ask for an extension.");
  await page.reload();
  await expect(draft).toHaveValue("");
  await expect(page.locator(".waves")).toHaveCount(0);
  await expect(page.locator(".shell")).toHaveCSS("background-image", /gradient/);
});

test("the transition starts once and a late opening cannot replace the next rehearsal", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await ready(page);
  await press(page, "End practice");
  await press(page, "Today");
  await page.evaluate(() => {
    sessionStorage.setItem("conversationDelay", "opening");
    document.addEventListener("animationstart", (event) => {
      if (event.animationName === "wave-lift") sessionStorage.setItem("waveLift", "yes");
    });
  });
  const draft = page.getByRole("textbox", { name: question });
  await draft.fill("Move a meeting.");
  await page.getByRole("button", { name: "Start rehearsing" }).evaluate((button) => {
    if (!(button instanceof HTMLButtonElement)) throw new Error("Missing start button");
    button.click();
    button.click();
  });
  await expect(page.getByText("Waiting for reply…")).toBeVisible();
  if (await page.evaluate(() => typeof document.startViewTransition === "function"))
    await expect.poll(() => stored(page, "waveLift")).toBe("yes");
  expect(await stored(page, "conversationStarts")).toBe("1");
  await press(page, "End conversation");
  await expect(draft).toHaveValue("");
  await page.evaluate(() => {
    sessionStorage.removeItem("conversationDelay");
    sessionStorage.setItem("conversationText", "How can I help?");
  });
  await draft.fill("Ask to return a book.");
  await press(page, "Start rehearsing");
  const prompt = page.getByRole("heading", { name: "How can I help?" });
  await expect(prompt).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
  await expect(prompt).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("2");
  expect(await stored(page, "micStarts")).toBeNull();
});

test("cancelling a partner change discards the selected local voice", async ({ page }) => {
  await mockVoices(page, [us, uk]);
  await ready(page);
  await begin(page);
  async function chooseText() {
    await press(page, "Change partner · OpenAI");
    await page.getByLabel("Model and voice").click();
    await page.getByLabel("Conversation model").selectOption("gpt-6-luna");
    return page.getByLabel("English voice");
  }
  const voice = await chooseText();
  await voice.selectOption(uk.voiceURI);
  await press(page, "Cancel");
  await expect(await chooseText()).toHaveValue("");
});

test("closing a partner change keeps the active conversation, its provider and its microphone state", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  const trigger = page.getByRole("button", { name: "Change partner · OpenAI" });
  await trigger.click();
  const panel = page.getByRole("region", { name: "Change partner" });
  await panel.getByRole("button", { name: "Google Gemini" }).click();
  await expect(panel.getByRole("button", { name: "Start conversation" })).toBeDisabled();
  await page.keyboard.press("ControlOrMeta+Enter");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "conversationEnds")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBe("1");
  await trigger.click();
  await page.getByRole("heading", { name: "Does Tuesday work for you?" }).click();
  await expect(panel).toHaveCount(0);
  await press(page, "Type a reply");
  await page.getByLabel("Your reply").fill("Could we meet on Thursday?");
  await press(page, "Send reply");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("1");
});

test("a Gemini choice requires confirmation and cannot start on its own", async ({ page }) => {
  await openDesktop(page);
  await page.getByRole("textbox", { name: question }).fill("Present our work schedule.");
  await press(page, "Set up AI partner");
  const panel = page.getByRole("region", { name: "Conversation partner" });
  await panel.getByRole("button", { name: "Google Gemini" }).click();
  await press(page, "Add key");
  await press(page, "Done");
  await press(page, "Start rehearsing");
  await expect(panel).toBeVisible();
  await panel.getByRole("checkbox", { name: /18 or older/ }).check();
  await press(page, "Done");
  expect(await stored(page, "conversationStarts")).toBeNull();
  await press(page, "Start rehearsing");
  await expect(page.getByRole("button", { name: "Change partner · Google Gemini" })).toBeVisible();
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null")).toMatchObject({
    professional: true,
    model: "gemini-4-live",
  });
  expect(await stored(page, "micStarts")).toBeNull();
});
