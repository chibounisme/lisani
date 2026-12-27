import { expect, test } from "@playwright/test";
import { begin, openRehearsal } from "../support/conversation";
import { openDesktop, press } from "../support/desktop";
import { enlargeText, stored } from "../support/features";

test("reconnecting in Settings keeps the key without starting a call or offering a preview", async ({
  page,
}) => {
  await openDesktop(page);
  await press(page, "Settings");
  const panel = page.getByRole("main");
  await expect(panel.getByRole("heading", { name: "Settings" })).toBeVisible();
  expect(await stored(page, "provider_status")).toBeNull();
  await press(page, "Connect");
  await expect(panel.getByRole("button", { name: "Disconnect" })).toBeEnabled();
  await press(page, "Disconnect");
  await expect(panel.getByRole("button", { name: "Connect", exact: true })).toBeEnabled();
  expect(await stored(page, "openaiSaved")).toBe("yes");
  await press(page, "Connect");
  await expect(panel.getByRole("button", { name: "Disconnect" })).toBeEnabled();
  await expect(panel.getByText("Key saved")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Preview voice" })).toHaveCount(0);
  await expect(panel).not.toContainText(/Calls share your scenario|API charges may apply/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await stored(page, "conversationStarts")).toBeNull();
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "set_provider_key")).toBe("1");
});

test("Settings and live calls share one configuration", async ({ page }) => {
  await openDesktop(page);
  await press(page, "Settings");
  const disconnect = page.getByRole("button", { name: "Disconnect" });
  const model = page.getByText("GPT-Live 1.2 · Marin", { exact: true });
  const voice = page.getByRole("combobox", { name: "Voice", exact: true });
  const language = page.getByLabel("Language", { exact: true });
  await expect(page.getByText("Voice", { exact: true })).toBeVisible();
  await expect(model).toBeVisible();
  await press(page, "Connect");
  await expect(disconnect).toBeEnabled();
  const checkShared = async () => {
    await expect(language).toHaveCount(0);
    await expect(voice).toHaveCount(0);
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
  const reviewer = page.getByRole("combobox", { name: "Review model" });
  await expect(reviewer).toHaveAccessibleDescription(
    "Your voice, the scenario, both transcripts and timing.",
  );
  await expect(reviewer.locator("option")).toHaveText(["GPT-6.3 Astra", "GPT-6 Luna"]);
  const switches = page.getByRole("main").getByRole("switch");
  await expect(switches).toHaveCount(0);
  await reviewer.selectOption("gpt-6-luna");
  await expect(switches).toHaveCount(0);
  await expect(reviewer).toHaveAccessibleDescription(
    "The scenario, both transcripts and timing. No audio or video.",
  );
  await expect(
    page.getByText("The scenario, both transcripts and timing. No audio or video."),
  ).toBeVisible();
  await page.reload();
  await openRehearsal(page);
  await press(page, "Settings");
  await expect(disconnect).toBeEnabled();
  await expect(model).toBeVisible();
  await checkShared();
  await expect(reviewer).toHaveValue("gpt-6-luna");
  await reviewer.selectOption("gpt-6.3-astra");
  await expect(reviewer).toHaveValue("gpt-6.3-astra");
  await expect(switches).toHaveCount(0);
  await reviewer.selectOption("gpt-6-luna");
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
    voice: "marin",
    speed: 1,
    difficulty: "everyday",
  });
  await page.setViewportSize({ width: 760, height: 580 });
  await enlargeText(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(page.getByRole("button", { name: "Call options" })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Call settings" })).toHaveCount(0);
  await expect(disconnect).toHaveCount(0);
  await expect(voice).toHaveCount(0);
  await expect(reviewer).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Microphone" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "End call" })).toBeInViewport();
  expect(await stored(page, "conversationStarts")).toBe("1");
});
