import { expect, type Page, test } from "@playwright/test";
import { begin, openRehearsal } from "./conversation";
import { openDesktop, press } from "./desktop";
import { enlargeText, stored } from "./features";

async function openProviders(page: Page) {
  await press(page, "Settings");
  await press(page, "Providers");
}

test("the paid voice check requests a greeting without a scene only after confirmation", async ({
  page,
}) => {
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
  await expect(page.getByRole("region", { name: "Test OpenAI" })).toContainText("a short greeting");
  await press(page, "Run paid test");
  await expect(page.getByText(/Reply received in/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Test OpenAI" })).toContainText("Hello there.");
  expect(await stored(page, "sceneShared")).toBe("null");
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
  const model = page.getByText("GPT-Live 1.2", { exact: true });
  await expect(page.getByLabel("Conversation model")).toHaveCount(0);
  await expect(model).toBeVisible();
  await press(page, "Add key");
  await expect(page.getByText(/Key saved/)).toBeVisible();
  await enabled.uncheck();
  await expect(model).toHaveCount(0);
  await expect(page.getByText(/Key saved/)).toHaveCount(0);
  await enabled.check();
  await expect(model).toBeVisible();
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
  await expect(model).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("1");
  expect(await stored(page, "set_provider_key")).toBe("1");
});

test("Settings, scene review and partner changes share one configuration", async ({ page }) => {
  await openDesktop(page);
  await openProviders(page);
  const enabled = page.getByRole("switch", { name: "Use OpenAI" });
  const model = page.getByText("GPT-Live 1.2", { exact: true });
  const speed = page.getByLabel("Speaking speed");
  const mode = page.getByLabel("Turn-taking");
  const difficulty = page.getByLabel("Difficulty");
  const voice = page.getByLabel("Partner voice");
  const language = page.getByLabel("Partner language");
  await enabled.check();
  await expect(model).toBeVisible();
  await press(page, "Add key");
  await expect(voice).toHaveCount(0);
  await press(page, "Conversation");
  await expect(enabled).toHaveCount(0);
  await expect(model).toHaveCount(0);
  await language.selectOption("Arabic");
  await voice.selectOption("gleam");
  await mode.selectOption("natural");
  await page.getByLabel("Wait after speech").selectOption("10");
  await speed.selectOption("0.8");
  await difficulty.selectOption("challenging");
  const checkShared = async (
    options = page.getByRole("button", { name: /Voice and practice/ }),
  ) => {
    await expect(model).toBeVisible();
    await options.click();
    await expect(language).toHaveValue("Arabic");
    await expect(voice).toHaveValue("gleam");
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
  await press(page, "Review scene");
  const listener = page.getByRole("textbox", { name: "Conversation partner" });
  await listener.fill("My friend");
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
  await expect(listener).toHaveValue("My friend");
  await expect(draft).toHaveValue("Ask a friend to meet on Friday.");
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
  await expect(language).toHaveValue("Arabic");
  await expect(difficulty).toHaveValue("challenging");
  await expect(voice).toHaveValue("gleam");
  await speed.selectOption("1.2");
  await press(page, "Cancel");
  await expect(page.getByRole("button", { name: "OpenAI settings" })).toBeFocused();
  await press(page, "OpenAI settings");
  await checkShared();
  expect(await stored(page, "conversationStarts")).toBe("1");
});

test("a former text partner cannot silently share audio", async ({ page }) => {
  await openDesktop(page, { speech: "unavailable" });
  await page.evaluate(() => {
    localStorage.setItem(
      "lisani.preferences.v1",
      JSON.stringify({ partner: { provider: "openai", openai: "gpt-6-luna" } }),
    );
    sessionStorage.setItem("openaiSaved", "yes");
  });
  await page.reload();
  await openRehearsal(page);
  await press(page, "Start conversation");
  const enabled = page.getByRole("switch", { name: "Use OpenAI" });
  await expect(enabled).not.toBeChecked();
  expect(await stored(page, "sceneShared")).toBeNull();
  await enabled.check();
  await expect(page.getByText(/OpenAI receives your scene and submitted recordings/)).toBeVisible();
  await press(page, "Done");
  await begin(page);
  expect(await stored(page, "speechPrompt")).toBeNull();
});
