import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { stored } from "./features";

async function openProviders(page: Page) {
  await press(page, "Settings");
  await press(page, "Providers");
}

function choose(page: Page, provider: string) {
  return page
    .getByRole("combobox", { name: "Conversation partner", exact: true })
    .selectOption(provider);
}

test("the paid voice check sends one fictional scene only after confirmation", async ({ page }) => {
  await openDesktop(page);
  await openProviders(page);
  await choose(page, "openai");
  await press(page, "Add key");
  await expect(page.getByLabel("Partner voice")).toHaveCount(0);
  await press(page, "Conversation");
  await expect(page.getByLabel("Partner voice")).toBeVisible();
  await expect(page.getByLabel("Conversation model")).toHaveCount(0);
  await expect(page.getByLabel("Conversation partner")).toHaveCount(0);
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

test("changing partners keeps the chosen model and never retries a failed paid check", async ({
  page,
}) => {
  await openDesktop(page, { mac: true });
  await press(page, "Set up AI partner");
  const panel = page.getByRole("region", { name: "Providers", exact: true });
  await expect(panel).toBeVisible();
  await choose(page, "openai");
  await expect(panel.getByText(/OpenAI receives your scene|separate from ChatGPT/)).toHaveCount(0);
  const model = page.getByLabel("Conversation model");
  await model.selectOption("gpt-realtime-2.1");
  await press(page, "Add key");
  await expect(page.getByText(/Key saved/)).toBeVisible();
  await choose(page, "openrouter");
  await model.selectOption("google/gemini-3.1-flash-lite");
  await expect(page.getByText(/Key saved/)).toHaveCount(0);
  await choose(page, "openai");
  await expect(model).toHaveValue("gpt-realtime-2.1");
  await expect(page.getByText(/Key saved/)).toBeVisible();
  await press(page, "Conversation");
  await page.evaluate(() => sessionStorage.setItem("conversationFailure", "reply"));
  await press(page, "Test voice");
  await press(page, "Run paid test");
  await expect(page.getByRole("alert")).toContainText("could not reply");
  await press(page, "Cancel");
  await press(page, "Providers");
  await choose(page, "openrouter");
  await expect(model).toHaveValue("google/gemini-3.1-flash-lite");
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("1");
  expect(await stored(page, "set_provider_key")).toBe("1");
});

test("returning to Today keeps the draft when Manage closes or removes a key", async ({ page }) => {
  await openDesktop(page);
  const draft = page.getByRole("textbox", { name: "What do you want to say?" });
  await draft.fill("Ask for a later call.");
  await press(page, "Set up AI partner");
  const setup = page.getByRole("region", { name: "Providers", exact: true });
  await choose(page, "openrouter");
  await press(page, "Add key");
  await press(page, "Manage");
  await press(page, "Remove OpenRouter key");
  await page.keyboard.press("Escape");
  await expect(setup.getByRole("button", { name: "Remove OpenRouter key" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(setup.getByRole("button", { name: "Manage" })).toBeFocused();
  expect(await stored(page, "remove_provider_key")).toBeNull();
  await press(page, "Manage");
  await press(page, "Remove OpenRouter key");
  await press(page, "Remove key");
  await expect(setup.getByRole("button", { name: "Add key" })).toBeFocused();
  expect(await stored(page, "remove_provider_key")).toBe("1");
  await page.keyboard.press("Escape");
  await expect(draft).toBeFocused();
  await expect(draft).toHaveValue("Ask for a later call.");
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("changing providers invalidates Gemini consent and a pending paid confirmation", async ({
  page,
}) => {
  await openDesktop(page);
  await openProviders(page);
  await choose(page, "gemini");
  await expect(page.getByText("Gemini 4 Live", { exact: true })).toBeVisible();
  await press(page, "Add key");
  await press(page, "Conversation");
  const testVoice = page.getByRole("button", { name: "Test voice" });
  await expect(testVoice).toHaveCount(0);
  await press(page, "Providers");
  const consent = page.getByRole("checkbox", { name: /I’m 18/ });
  await consent.check();
  await press(page, "Conversation");
  await testVoice.click();
  await expect(page.getByRole("region", { name: "Test Google Gemini" })).toBeVisible();
  await press(page, "Providers");
  await choose(page, "openai");
  await choose(page, "gemini");
  await expect(consent).not.toBeChecked();
  await press(page, "Conversation");
  await expect(page.getByRole("button", { name: "Run paid test" })).toHaveCount(0);
  await expect(testVoice).toHaveCount(0);
  expect(await stored(page, "conversationStarts")).toBeNull();
});
