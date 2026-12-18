import { expect, test } from "@playwright/test";
import { begin, ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, stored } from "./features";

const question = "What do you want to say?";

test("a missing partner opens Settings, and Enter in a draft never submits it", async ({
  page,
}) => {
  await openDesktop(page, { denied: true });
  const draft = page.getByRole("textbox", { name: question });
  await draft.fill("Move the meeting.");
  await draft.press("Enter");
  await page.keyboard.insertText("Ask for Friday.");
  await expect(draft).toHaveValue("Move the meeting.\nAsk for Friday.");
  await press(page, "Start rehearsing");
  const panel = page.getByRole("region", { name: "Providers", exact: true });
  await expect(panel).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await panel.getByLabel("Conversation partner").selectOption("openai");
  await press(page, "Add key");
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(draft).toBeFocused();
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

test("OpenAI settings keeps the full draft private and returns without sending", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page);
  await press(page, "End practice");
  await press(page, "Today");
  const draft = page.getByRole("textbox", { name: question });
  await draft.fill("Change a meeting.");
  await press(page, "Listener and goal");
  await page.getByLabel("Who’s listening?").fill("A colleague");
  await page.getByLabel("Your goal").fill("Pick a date");
  const settings = page.getByRole("button", { name: "OpenAI settings" });
  await expect(settings).not.toHaveAttribute("aria-expanded");
  await settings.press("Enter");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Settings" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByRole("button", { name: "Providers", pressed: true })).toBeVisible();
  await expect(draft).toHaveCount(0);
  const model = page.getByLabel("Conversation model");
  await model.selectOption("gpt-realtime-2.1");
  await press(page, "Theme");
  await expect(page.getByRole("switch", { name: "Larger text" })).toBeVisible();
  await press(page, "Back to Today");
  await expect(draft).toBeFocused();
  await expect(draft).toHaveValue("Change a meeting.");
  await expect(model).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Use OpenAI" })).toHaveCount(0);
  await press(page, "Listener and goal");
  await expect(page.getByLabel("Who’s listening?")).toHaveValue("A colleague");
  await expect(page.getByLabel("Your goal")).toHaveValue("Pick a date");
  expect(await stored(page, "conversationStarts")).toBeNull();
  expect(await stored(page, "sceneShared")).toBeNull();
  await press(page, "Start rehearsing");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null").model).toBe(
    "gpt-realtime-2.1",
  );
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

test("the waves move only on Today and pause while writing or editing details", async ({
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
  await press(page, "Listener and goal");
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

test("an old preference cannot hide waves on Today or in setup", async ({ page }) => {
  await openDesktop(page);
  await page.evaluate(() =>
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ waves: false })),
  );
  await page.reload();
  await expect(page.locator(".waves")).toBeVisible();
  await expect(page.locator(".shell")).toHaveCSS("background-image", /gradient/);
  const draft = page.getByRole("textbox", { name: question });
  await draft.fill("Ask for an extension.");
  await press(page, "Settings");
  await press(page, "Sample call and setup");
  await expect(page.locator(".onboarding .waves")).toBeVisible();
  await press(page, "Skip to Today");
  await expect(draft).toHaveValue("Ask for an extension.");
  await page.reload();
  await expect(draft).toHaveValue("");
  await expect(page.locator(".waves")).toBeVisible();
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

test("a Gemini choice requires confirmation and cannot start on its own", async ({ page }) => {
  await openDesktop(page);
  await page.getByRole("textbox", { name: question }).fill("Present our work schedule.");
  await press(page, "Set up AI partner");
  await page.getByLabel("Conversation partner").selectOption("gemini");
  await press(page, "Add key");
  await press(page, "Back to Today");
  await expect(page.getByRole("button", { name: "Start rehearsing" })).toBeDisabled();
  await page.getByRole("checkbox", { name: /18 or older/ }).check();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await press(page, "Start rehearsing");
  await expect(page.getByRole("button", { name: "Conversation settings" })).toBeVisible();
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null")).toMatchObject({
    professional: true,
    model: "gemini-4-live",
  });
  expect(await stored(page, "micStarts")).toBeNull();
});
