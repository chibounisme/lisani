import { expect, test } from "@playwright/test";
import { begin, openRehearsal } from "./conversation";
import { openDesktop, press } from "./desktop";
import { enlargeText, stored } from "./features";

test("the paid voice check requests a greeting without a scene only after confirmation", async ({
  page,
}) => {
  await openDesktop(page);
  await press(page, "Settings");
  await press(page, "Connect");
  await expect(page.getByRole("button", { name: "Disconnect" })).toBeEnabled();
  await press(page, "Preview voice");
  await expect(page.getByRole("dialog", { name: "Voice sample" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await press(page, "Cancel");
  await expect(page.getByRole("button", { name: "Preview voice" })).toBeFocused();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await press(page, "Preview voice");
  await expect(page.getByRole("dialog", { name: "Voice sample" })).toContainText(
    "a short greeting",
  );
  await expect(page.getByRole("dialog")).toContainText("API charges may apply");
  await press(page, "Play sample");
  await expect(page.getByRole("dialog", { name: "Voice sample" })).toContainText("Hello there.");
  await expect(page.getByRole("dialog")).not.toContainText(/Reply received|Estimated cost/);
  expect(await stored(page, "sceneShared")).toBe("null");
  expect(await stored(page, "conversationPreview")).toBe("yes");
  expect(await stored(page, "conversationReplies")).toBe("1");
  expect(await stored(page, "micStarts")).toBeNull();
  await press(page, "Done");
  await expect(page.getByRole("button", { name: "View usage" })).toHaveCount(0);
  await press(page, "Usage");
  await press(page, "OpenAI usage");
  expect(await stored(page, "providerPage")).toBe("openaiUsage");
});

test("reconnecting to OpenAI keeps the model and never retries a failed paid check", async ({
  page,
}) => {
  await openDesktop(page, { mac: true });
  await press(page, "Settings");
  const panel = page.getByRole("main");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(panel.getByRole("switch")).toHaveCount(0);
  expect(await stored(page, "provider_status")).toBeNull();
  await expect(panel.getByText(/share your scenario with OpenAI/)).toBeVisible();
  const model = page.getByText("GPT-Live 1.2", { exact: true });
  await expect(page.getByLabel("Conversation model")).toHaveCount(0);
  await expect(model).toHaveCount(0);
  await press(page, "Connect");
  await expect(page.getByText(/Key saved/)).toBeVisible();
  await press(page, "Disconnect");
  await expect(page.getByRole("button", { name: "Preview voice" })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Connect", exact: true })).toBeEnabled();
  expect(await stored(page, "openaiSaved")).toBe("yes");
  await press(page, "Connect");
  await expect(page.getByRole("button", { name: "Preview voice" })).toBeEnabled();
  await expect(page.getByText(/Key saved/)).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("conversationFailure", "reply"));
  await press(page, "Preview voice");
  await press(page, "Play sample");
  await expect(page.getByRole("alert")).toContainText("could not reply");
  await press(page, "Cancel");
  await press(page, "Disconnect");
  await press(page, "Connect");
  await expect(panel.getByRole("button", { name: "Disconnect" })).toBeEnabled();
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "{}").model).toBe("gpt-live-1.2");
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("1");
  expect(await stored(page, "set_provider_key")).toBe("1");
});

test("Settings and live calls share one configuration", async ({ page }) => {
  await openDesktop(page);
  await press(page, "Settings");
  const disconnect = page.getByRole("button", { name: "Disconnect" });
  const model = page.getByText("GPT-Live 1.2", { exact: true });
  const voice = page.getByLabel("Voice", { exact: true });
  const language = page.getByLabel("Language", { exact: true });
  await expect(model).toHaveCount(0);
  await press(page, "Connect");
  await expect(disconnect).toBeEnabled();
  await expect(voice).toBeVisible();
  await voice.selectOption("gleam");
  const checkShared = async () => {
    await expect(language).toHaveCount(0);
    await expect(voice).toHaveValue("gleam");
    await expect(
      page.getByRole("combobox", {
        name: /Speaking speed|Difficulty|How to speak|Wait after speech/,
      }),
    ).toHaveCount(0);
  };
  await checkShared();
  await press(page, "Manage");
  await press(page, "Remove OpenAI key");
  const confirmation = page.getByRole("dialog", { name: /Remove the OpenAI key/ });
  await expect(confirmation.getByRole("button", { name: "Cancel" })).toBeFocused();
  await confirmation.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Remove OpenAI key" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Manage" })).toBeFocused();
  expect(await stored(page, "remove_provider_key")).toBeNull();
  await checkShared();
  await page.reload();
  await openRehearsal(page);
  await press(page, "Settings");
  await expect(disconnect).toBeEnabled();
  await expect(model).toHaveCount(0);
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
    language: "English",
    voice: "gleam",
    speed: 1,
    difficulty: "everyday",
  });
  await page.setViewportSize({ width: 760, height: 580 });
  await enlargeText(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(page.getByRole("button", { name: "Call settings" })).toHaveCount(0);
  await expect(disconnect).toHaveCount(0);
  await expect(voice).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Microphone" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "End call" })).toBeInViewport();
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
