import { expect, type Page, test } from "@playwright/test";
import { begin, openRehearsal } from "./conversation";
import { openDesktop, press } from "./desktop";
import { enlargeText, stored } from "./features";

async function openAISettings(page: Page) {
  await press(page, "Settings");
  await press(page, "AI settings");
}

test("the paid voice check requests a greeting without a scene only after confirmation", async ({
  page,
}) => {
  await openDesktop(page);
  await openAISettings(page);
  await press(page, "Connect");
  await expect(page.getByRole("button", { name: "Disconnect" })).toBeEnabled();
  await press(page, "Conversation");
  await press(page, "Test voice");
  await expect(page.getByRole("dialog", { name: "Voice sample" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await press(page, "Cancel");
  await expect(page.getByRole("button", { name: "Test voice" })).toBeFocused();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await press(page, "Test voice");
  await expect(page.getByRole("dialog", { name: "Voice sample" })).toContainText(
    "a short greeting",
  );
  await press(page, "Play sample");
  await expect(page.getByText(/Reply received in/)).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Voice sample" })).toContainText("Hello there.");
  expect(await stored(page, "sceneShared")).toBe("null");
  expect(await stored(page, "conversationPreview")).toBe("yes");
  expect(await stored(page, "conversationReplies")).toBe("1");
  expect(await stored(page, "micStarts")).toBeNull();
  await press(page, "Done");
  await press(page, "AI settings");
  await press(page, "View usage");
  expect(await stored(page, "providerPage")).toBe("openaiUsage");
});

test("reconnecting to OpenAI keeps the model and never retries a failed paid check", async ({
  page,
}) => {
  await openDesktop(page, { mac: true });
  await openAISettings(page);
  const panel = page.getByRole("region", { name: "AI settings", exact: true });
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(panel.getByRole("switch")).toHaveCount(0);
  expect(await stored(page, "provider_status")).toBeNull();
  await expect(panel.getByText(/share your scenario with OpenAI/)).toBeVisible();
  const model = page.getByText("GPT-Live 1.2", { exact: true });
  await expect(page.getByLabel("Conversation model")).toHaveCount(0);
  await expect(model).toBeVisible();
  await press(page, "Connect");
  await expect(page.getByText(/Key saved/)).toBeVisible();
  await press(page, "Disconnect");
  await expect(model).toBeVisible();
  await expect(panel.getByRole("button", { name: "Connect", exact: true })).toBeEnabled();
  expect(await stored(page, "openaiSaved")).toBe("yes");
  await press(page, "Connect");
  await expect(model).toBeVisible();
  await expect(page.getByText(/Key saved/)).toBeVisible();
  await press(page, "Conversation");
  await page.evaluate(() => sessionStorage.setItem("conversationFailure", "reply"));
  await press(page, "Test voice");
  await press(page, "Play sample");
  await expect(page.getByRole("alert")).toContainText("could not reply");
  await press(page, "Cancel");
  await press(page, "AI settings");
  await press(page, "Disconnect");
  await press(page, "Connect");
  await expect(panel.getByRole("button", { name: "Disconnect" })).toBeEnabled();
  await expect(model).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("1");
  expect(await stored(page, "set_provider_key")).toBe("1");
});

test("Settings and live calls share one configuration", async ({ page }) => {
  await openDesktop(page);
  await openAISettings(page);
  const disconnect = page.getByRole("button", { name: "Disconnect" });
  const model = page.getByText("GPT-Live 1.2", { exact: true });
  const voice = page.getByLabel("Voice", { exact: true });
  const language = page.getByLabel("Language", { exact: true });
  await expect(model).toBeVisible();
  await press(page, "Connect");
  await expect(disconnect).toBeEnabled();
  await expect(voice).toHaveCount(0);
  await press(page, "Conversation");
  await expect(disconnect).toHaveCount(0);
  await expect(model).toHaveCount(0);
  await language.selectOption("Arabic");
  await voice.selectOption("gleam");
  const checkShared = async () => {
    await expect(language).toHaveValue("Arabic");
    await expect(voice).toHaveValue("gleam");
    await expect(
      page.getByRole("combobox", {
        name: /Speaking speed|Difficulty|How to speak|Wait after speech/,
      }),
    ).toHaveCount(0);
  };
  await checkShared();
  await page.reload();
  await openRehearsal(page);
  await openAISettings(page);
  await expect(disconnect).toBeEnabled();
  await expect(model).toBeVisible();
  await press(page, "Conversation");
  await checkShared();
  await press(page, "Practice");
  await expect(page.getByRole("radio", { name: "Ask your manager for more time" })).toBeChecked();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  expect(await stored(page, "sceneShared")).toBeNull();
  expect(await stored(page, "micStarts")).toBeNull();
  await begin(page);
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null")).toMatchObject({
    model: "gpt-live-1.2",
    live: true,
    language: "Arabic",
    voice: "gleam",
    speed: 1,
    difficulty: "everyday",
  });
  await page.setViewportSize({ width: 760, height: 580 });
  await enlargeText(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await press(page, "Call settings");
  const dialog = page.getByRole("dialog", { name: "Call settings" });
  await expect(dialog).toBeVisible();
  await expect(disconnect).toHaveCount(0);
  await checkShared();
  await expect(dialog.getByRole("button", { name: "Test voice" })).toHaveCount(0);
  await expect(dialog.getByRole("textbox")).toHaveCount(0);
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await press(page, "AI settings");
  await expect(disconnect).toHaveCount(0);
  await press(page, "Manage");
  await press(page, "Remove OpenAI key");
  const confirmation = page.getByRole("dialog", { name: /Remove the OpenAI key/ });
  await expect(confirmation.getByRole("button", { name: "Cancel" })).toBeFocused();
  await confirmation.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Remove OpenAI key" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Manage" })).toBeFocused();
  expect(await stored(page, "remove_provider_key")).toBeNull();
  await press(page, "Back");
  await checkShared();
  await voice.selectOption("marin");
  await press(page, "Cancel");
  await expect(page.getByRole("button", { name: "Call settings" })).toBeFocused();
  await press(page, "Call settings");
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
  await press(page, "Start");
  await expect(page.getByRole("dialog", { name: "Connect to OpenAI" })).toBeVisible();
  expect(await stored(page, "provider_status")).toBeNull();
  expect(await stored(page, "sceneShared")).toBeNull();
  await expect(page.getByText(/stream audio while you’re unmuted/)).toBeVisible();
  await press(page, "Connect");
  await begin(page);
  expect(await stored(page, "speechPrompt")).toBeNull();
});
