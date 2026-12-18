import { expect, type Page, test } from "@playwright/test";
import { openPracticeCall } from "./conversation";
import { openDesktop, press } from "./desktop";
import { enlargeText, stored } from "./features";

async function openProviders(page: Page) {
  await press(page, "Settings");
  await press(page, "Providers");
}

test("the paid voice check sends one fictional scene only after confirmation", async ({ page }) => {
  await openDesktop(page);
  await openProviders(page);
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Add key");
  await press(page, "Conversation");
  await press(page, "Test voice");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await press(page, "Cancel");
  await expect(page.getByRole("button", { name: "Test voice" })).toBeFocused();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await press(page, "Test voice");
  await press(page, "Run paid test");
  await expect(page.getByRole("region", { name: "Test OpenAI" })).toContainText(
    "Does Tuesday work for you?",
  );
  expect(await stored(page, "conversationPreview")).toBe("yes");
  expect(await stored(page, "conversationReplies")).toBe("1");
  expect(await stored(page, "micStarts")).toBeNull();
  await press(page, "Close sample");
  await press(page, "Providers");
  await press(page, "View usage");
  expect(await stored(page, "providerPage")).toBe("openaiUsage");
});

test("switching OpenAI off and on keeps the model and never retries a failed paid check", async ({
  page,
}) => {
  await openDesktop(page, { mac: true });
  await openProviders(page);
  const panel = page.getByRole("region", { name: "Providers", exact: true });
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  const enabled = panel.getByRole("switch", { name: "Use OpenAI" });
  await enabled.check();
  await expect(
    panel.getByText(/OpenAI receives your scene and submitted recordings/),
  ).toBeVisible();
  const model = page.getByLabel("Conversation model");
  await expect(model.locator("option")).toHaveText([
    "GPT-Realtime 2.1 mini",
    "GPT-Realtime 2.1",
    "GPT-6 Luna",
  ]);
  await model.selectOption("gpt-realtime-2.1");
  await press(page, "Add key");
  await expect(page.getByText(/Key saved/)).toBeVisible();
  await enabled.uncheck();
  await expect(model).toHaveCount(0);
  await expect(page.getByText(/Key saved/)).toHaveCount(0);
  await enabled.check();
  await expect(model).toHaveValue("gpt-realtime-2.1");
  await expect(page.getByText(/Key saved/)).toBeVisible();
  await press(page, "Conversation");
  await page.evaluate(() => sessionStorage.setItem("conversationFailure", "reply"));
  await press(page, "Test voice");
  await press(page, "Run paid test");
  await expect(page.getByRole("alert")).toContainText("could not reply");
  await press(page, "Cancel");
  await press(page, "Providers");
  await enabled.uncheck();
  await enabled.check();
  await expect(model).toHaveValue("gpt-realtime-2.1");
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("1");
  expect(await stored(page, "set_provider_key")).toBe("1");
});

test("Settings, Today, prepared scenes and partner changes share one configuration", async ({
  page,
}) => {
  await openDesktop(page);
  await openProviders(page);
  const enabled = page.getByRole("switch", { name: "Use OpenAI" });
  const model = page.getByLabel("Conversation model");
  const speed = page.getByLabel("Speaking speed");
  const mode = page.getByLabel("Turn-taking");
  const difficulty = page.getByLabel("Difficulty");
  const voice = page.getByLabel("Partner voice");
  const language = page.getByLabel("Partner language");
  await enabled.check();
  await model.selectOption("gpt-realtime-2.1");
  await press(page, "Add key");
  await expect(voice).toHaveCount(0);
  await press(page, "Conversation");
  await expect(enabled).toHaveCount(0);
  await expect(model).toHaveCount(0);
  await language.selectOption("Arabic");
  await voice.selectOption("cedar");
  await mode.selectOption("natural");
  await page.getByLabel("Wait after speech").selectOption("10");
  await speed.selectOption("0.8");
  await difficulty.selectOption("challenging");
  const checkShared = async (
    options = page.getByRole("button", { name: /Voice and practice/ }),
  ) => {
    await expect(model).toHaveValue("gpt-realtime-2.1");
    await options.click();
    await expect(language).toHaveValue("Arabic");
    await expect(voice).toHaveValue("cedar");
    await expect(speed).toHaveValue("0.8");
    await expect(mode).toHaveValue("natural");
    await expect(page.getByLabel("Wait after speech")).toHaveValue("10");
    await expect(difficulty).toHaveValue("challenging");
  };
  await page.reload();
  const draft = page.getByRole("textbox", { name: "What do you want to say?" });
  await draft.fill("Ask a friend to meet on Friday.");
  await openProviders(page);
  await expect(page.getByRole("button", { name: "Providers", pressed: true })).toBeVisible();
  await expect(enabled).toBeChecked();
  await checkShared(page.getByRole("button", { name: "Conversation", exact: true }));
  await press(page, "Today");
  await expect(draft).toHaveValue("Ask a friend to meet on Friday.");
  expect(await stored(page, "sceneShared")).toBeNull();
  await openPracticeCall(page);
  await press(page, "OpenAI settings");
  const heading = page.getByRole("heading", { name: "Settings" });
  await expect(heading).toBeFocused();
  await expect(page.getByRole("button", { name: "Start conversation" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "End practice" })).toHaveCount(0);
  await expect(enabled).toBeChecked();
  await checkShared();
  await press(page, "Done");
  await expect(page.getByRole("button", { name: "OpenAI settings" })).toBeFocused();
  await press(page, "Start conversation");
  await page.setViewportSize({ width: 760, height: 580 });
  await enlargeText(page);
  await press(page, "OpenAI settings");
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("region", { name: "Change partner" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Does Tuesday work for you?" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "End conversation" })).toHaveCount(0);
  await expect(enabled).toHaveCount(0);
  await checkShared();
  await expect(page.getByRole("button", { name: "Test voice" })).toHaveCount(0);
  await page.getByText("Review scene").click();
  await expect(page.getByText("A dental receptionist")).toBeVisible();
  expect(await page.getByRole("main").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(
    true,
  );
  await press(page, "Manage");
  await press(page, "Remove OpenAI key");
  const keys = page.getByRole("region", { name: "Saved keys" });
  const cancel = page.getByRole("button", { name: "Cancel", exact: true });
  await expect(cancel).toHaveCount(1);
  await expect(keys.getByRole("button", { name: "Cancel" })).toBeFocused();
  await cancel.click();
  await expect(keys.getByRole("button", { name: "Remove OpenAI key" })).toBeFocused();
  await expect(cancel).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Manage" })).toBeFocused();
  expect(await stored(page, "remove_provider_key")).toBeNull();
  await model.selectOption("gpt-realtime-2.1-mini");
  await expect(language).toHaveValue("Arabic");
  await expect(difficulty).toHaveValue("challenging");
  await expect(voice).toHaveValue("cedar");
  await speed.selectOption("1.2");
  await press(page, "Cancel");
  await expect(page.getByRole("button", { name: "OpenAI settings" })).toBeFocused();
  await press(page, "OpenAI settings");
  await checkShared();
  expect(await stored(page, "conversationStarts")).toBe("1");
});

test("a transcript partner requires system speech recognition before sharing the scene", async ({
  page,
}) => {
  await openDesktop(page, { speech: "permission" });
  const scene = page.getByRole("textbox", { name: "What do you want to say?" });
  await scene.fill("Reschedule a meeting.");
  await press(page, "Start rehearsing");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await page.getByLabel("Conversation model").selectOption("gpt-6-luna");
  await expect(
    page.getByText(/OpenAI receives your scene and your approved transcript/),
  ).toBeVisible();
  await press(page, "Add key");
  await press(page, "Back to Today");
  await expect(scene).toBeFocused();
  await press(page, "Start rehearsing");
  await expect(page.getByRole("region", { name: "Providers", exact: true })).toBeVisible();
  expect(await stored(page, "sceneShared")).toBeNull();
  expect(await stored(page, "speechPrompt")).toBeNull();
  await press(page, "Allow English speech recognition");
  await expect(page.getByText("Checking speech recognition…")).toHaveCount(0);
  expect(await stored(page, "speechPrompt")).toBe("yes");
  await press(page, "Back to Today");
  await expect(scene).toBeFocused();
  await expect(scene).toHaveValue("Reschedule a meeting.");
  expect(await stored(page, "conversationStarts")).toBeNull();
  await press(page, "Start rehearsing");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("1");
});

test("returning to Today while English is being checked keeps the scene local until Start", async ({
  page,
}) => {
  await openDesktop(page);
  await page.getByRole("textbox").fill("Ask for a different appointment.");
  await page.evaluate(() => sessionStorage.setItem("holdLookup", "yes"));
  await press(page, "Start rehearsing");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Add key");
  await page.getByLabel("Conversation model").selectOption("gpt-6-luna");
  await expect.poll(() => stored(page, "holdLookup")).toBe("pending");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("textbox")).toBeFocused();
  const start = page.getByRole("button", { name: "Start rehearsing" });
  await expect(start).toBeDisabled();
  await expect(page.getByText("Checking speech recognition…")).toBeVisible();
  await page.evaluate(() => {
    sessionStorage.removeItem("holdLookup");
    window.dispatchEvent(new Event("allow-lookup"));
  });
  await expect(start).toBeEnabled();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await start.click();
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
});
