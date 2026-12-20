import { expect, test } from "@playwright/test";
import { begin, hangUp, ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, stored } from "./features";

const question = "What do you want to say?";

test("a missing partner opens Settings, and Enter in a draft never submits it", async ({
  page,
}) => {
  await openDesktop(page, { denied: true });
  await expect(page.getByRole("main").getByRole("button")).toHaveText(["Review scene"]);
  const draft = page.getByRole("textbox", { name: question });
  await draft.fill("Move the meeting.");
  await draft.press("Enter");
  await page.keyboard.insertText("Ask for Friday.");
  await expect(draft).toHaveValue("Move the meeting.\nAsk for Friday.");
  await press(page, "Review scene");
  await page.getByLabel("Conversation partner").fill("My colleague");
  await press(page, "Set up AI partner");
  const panel = page.locator(".partner-settings");
  await expect(panel).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await panel.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Add key");
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start conversation" })).toBeFocused();
  await expect(draft).toHaveValue("Move the meeting.\nAsk for Friday.");
  expect(await stored(page, "studio")).toBe("busy");
  expect(await stored(page, "conversationStarts")).toBeNull();
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("Friday");
  await press(page, "Start conversation");
  await expect(page.getByRole("button", { name: "Open System Settings" })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await page.evaluate(() => {
    sessionStorage.setItem("granted", "yes");
    window.dispatchEvent(new Event("focus"));
  });
  await press(page, "Done");
  await expect(draft).toHaveValue("Move the meeting.\nAsk for Friday.");
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Unmute microphone" })).toBeEnabled();
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").getByRole("button", { name: "Hang up" }).click();
  await expect(draft).toHaveValue("");
});

for (const name of ["Conversation partner", question]) {
  test(`finishing partner setup returns focus to the empty “${name}” field`, async ({ page }) => {
    await ready(page, { provider: "off" });
    const field = page.getByRole("textbox", { name });
    await field.clear();
    await press(page, "Set up AI partner");
    await page.getByRole("switch", { name: "Use OpenAI" }).check();
    await press(page, "Done");
    await expect(field).toBeFocused();
    await expect(page.getByRole("button", { name: "Start conversation" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Set up AI partner" })).toHaveCount(0);
    expect(await stored(page, "conversationStarts")).toBeNull();
  });
}

test("going offline disables Start without asking to set up a connected partner again", async ({
  page,
  context,
}) => {
  await ready(page);
  const start = page.getByRole("button", { name: "Start conversation" });
  await context.setOffline(true);
  await expect(page.getByText("Reconnect to start the conversation.")).toBeVisible();
  await expect(start).toBeDisabled();
  await expect(page.locator(".composer").getByRole("button")).toHaveText(["Start conversation"]);
  await context.setOffline(false);
  await expect(start).toBeEnabled();
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("sidebar provider settings preserve the draft without sending it", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page);
  await press(page, "End practice");
  await press(page, "Today");
  const draft = page.getByRole("textbox", { name: question });
  const text = "I want to pick a new meeting date with a colleague.";
  await draft.fill(text);
  await expect(page.getByRole("textbox")).toHaveCount(1);
  await expect(page.locator(".composer").getByRole("button")).toHaveText(["Review scene"]);
  const settings = page.getByRole("button", { name: "Settings", exact: true });
  await settings.press("Enter");
  await expect(settings).toHaveAttribute("aria-current", "page");
  await press(page, "Providers");
  await expect(page.getByRole("button", { name: "Providers", pressed: true })).toBeVisible();
  await expect(draft).toHaveCount(0);
  const model = page.getByText("GPT-Live 1.2", { exact: true });
  await expect(model).toBeVisible();
  await press(page, "General");
  await expect(page.getByRole("group", { name: "Theme" })).toBeVisible();
  await press(page, "Today");
  await expect(draft).toHaveValue(text);
  await expect(model).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Use OpenAI" })).toHaveCount(0);
  expect(await stored(page, "conversationStarts")).toBeNull();
  expect(await stored(page, "sceneShared")).toBeNull();
  await press(page, "Review scene");
  await begin(page);
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null").model).toBe(
    "gpt-live-1.2",
  );
});

test("cancelling review keeps unsent changes and the next attempt needs confirmation", async ({
  page,
}) => {
  await ready(page);
  const draft = page.getByRole("textbox", { name: question });
  await draft.fill("Ask a neighbour for a favour.");
  await page.getByLabel("Conversation partner").fill("My neighbour");
  await page.keyboard.press("Escape");
  await expect(draft).toBeFocused();
  await expect(draft).toHaveValue("Ask a neighbour for a favour.");
  await press(page, "Review scene");
  await expect(page.getByLabel("Conversation partner")).toHaveValue("My neighbour");
  expect(await stored(page, "conversationStarts")).toBeNull();
  await begin(page);
  await hangUp(page);
  await expect(draft).toHaveValue("");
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

test("the waves move only on Today and pause while writing", async ({ page }) => {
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
  await page.getByRole("button", { name: "Review scene" }).focus();
  await expect.poll(motion).toEqual(["running", "running"]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(motion).toEqual([]);
  await expect(backdrop).toBeVisible();
  await page.emulateMedia({ contrast: "more" });
  await expect(backdrop).toBeHidden();
  await press(page, "Progress");
  await page.emulateMedia({ reducedMotion: "no-preference", contrast: "no-preference" });
  await expect(backdrop).toBeVisible();
  await expect.poll(motion).toEqual([]);
  await press(page, "Today");
  await expect.poll(motion).toEqual(["running", "running"]);
});

test("an old preference cannot hide waves on Today", async ({ page }) => {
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
  await press(page, "About Lisani");
  await press(page, "Back to Settings");
  await press(page, "Today");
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
  await press(page, "Review scene");
  if (await page.evaluate(() => typeof document.startViewTransition === "function"))
    await expect.poll(() => stored(page, "waveLift")).toBe("yes");
  await page.getByRole("button", { name: "Start conversation" }).evaluate((button) => {
    if (!(button instanceof HTMLButtonElement)) throw new Error("Missing start button");
    button.click();
    button.click();
  });
  await expect(page.getByText("Waiting for reply…")).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("1");
  await hangUp(page);
  await expect(draft).toHaveValue("");
  await page.evaluate(() => {
    sessionStorage.removeItem("conversationDelay");
    sessionStorage.setItem("conversationText", "How can I help?");
  });
  await draft.fill("Ask to return a book.");
  await press(page, "Review scene");
  await page.getByLabel("Conversation partner").fill("A librarian");
  await press(page, "Start conversation");
  const prompt = page.getByRole("heading", { name: "How can I help?" });
  await expect(prompt).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
  await expect(prompt).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("2");
  expect(await stored(page, "micStarts")).toBeNull();
});
