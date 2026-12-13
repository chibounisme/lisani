import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { stored } from "./features";

async function settings(page: Page) {
  await press(page, "Settings");
  await press(page, "Conversation");
}

function choose(page: Page, provider: string) {
  return page
    .getByRole("combobox", { name: "Conversation partner", exact: true })
    .selectOption(provider);
}

test("setup and Settings share the OpenAI key while coaching stays optional", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page, { firstRun: true, mac: true });
  await page.locator("html").evaluate((root) => root.classList.add("large"));
  await expect(page.getByLabel("Conversation partner")).toHaveValue("off");
  await choose(page, "openai");
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await press(page, "Get an API key");
  expect(await stored(page, "providerPage")).toBe("openai");
  await press(page, "Add key");
  await expect(page.getByText("Key saved")).toBeVisible();
  await page.getByText("Voice and conversation", { exact: true }).click();
  await page.getByLabel("Partner voice").selectOption("cedar");
  await expect(page.getByRole("button", { name: "Finish setup" })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await press(page, "Finish setup");
  await press(page, "Settings");
  await press(page, "Coaching");
  const coaching = page.getByRole("switch", { name: "Use OpenAI" });
  await expect(coaching).not.toBeChecked();
  await coaching.check();
  await expect(page.getByText("Key saved")).toBeVisible();
  await coaching.uncheck();
  await press(page, "Conversation");
  await expect(page.getByText("Key saved")).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBeNull();
  expect(await stored(page, "micStarts")).toBeNull();
  await page.reload();
  await settings(page);
  await expect(page.getByRole("button", { name: "Test voice" })).toBeEnabled();
  await expect(page.getByText("Key saved")).toBeVisible();
  expect(await stored(page, "openaiRestores")).toBe("1");
  await page.getByText("Voice and conversation", { exact: true }).click();
  await expect(page.getByLabel("Partner voice")).toHaveValue("cedar");
  await press(page, "Coaching");
  await coaching.check();
  await press(page, "Manage");
  await press(page, "Remove OpenAI key");
  await press(page, "Remove key");
  await expect(page.getByText("Saved OpenAI key removed.")).toBeVisible();
  await press(page, "Conversation");
  await expect(page.getByRole("button", { name: "Test voice" })).toHaveCount(0);
});

test("the paid voice check sends one fictional scene only after confirmation", async ({ page }) => {
  await openDesktop(page);
  await settings(page);
  await choose(page, "openai");
  await press(page, "Add key");
  await press(page, "Test voice");
  await press(page, "Cancel");
  expect(await stored(page, "conversationStarts")).toBeNull();
  await press(page, "Test voice");
  await press(page, "Run paid test");
  await expect(page.getByRole("dialog")).toContainText("Does Tuesday work for you?");
  expect(await stored(page, "conversationPreview")).toBe("yes");
  expect(await stored(page, "conversationReplies")).toBe("1");
  expect(await stored(page, "micStarts")).toBeNull();
  await press(page, "Done");
  await press(page, "View usage");
  expect(await stored(page, "providerPage")).toBe("openaiUsage");
});

test("switching between Gemini and OpenRouter preserves their own keys and models", async ({
  page,
}) => {
  await openDesktop(page, { mac: false });
  await settings(page);
  await choose(page, "gemini");
  await press(page, "View usage");
  expect(await stored(page, "providerPage")).toBe("geminiUsage");
  expect(await stored(page, "conversationStarts")).toBeNull();
  await press(page, "Add key");
  await expect(page.getByText("Key saved")).toBeVisible();
  await expect(page.getByRole("button", { name: "Test voice" })).toHaveCount(0);
  await page.getByRole("checkbox", { name: /18 or older/ }).check();
  await expect(page.getByRole("button", { name: "Test voice" })).toBeVisible();
  await choose(page, "openrouter");
  const model = page.getByLabel("Conversation model");
  await model.selectOption("google/gemini-3.1-flash-lite");
  await expect(page.getByText(/OpenRouter and Google Vertex AI/)).toBeVisible();
  await expect(page.getByText(/approved words and recent dialogue/)).toBeVisible();
  await expect(page.getByText(/provider may bill you separately/)).toBeVisible();
  await press(page, "Add key");
  await expect(page.getByText("Key saved")).toBeVisible();
  await choose(page, "gemini");
  await expect(page.getByText("Key saved")).toBeVisible();
  expect(await stored(page, "geminiRestores")).toBeNull();
  await press(page, "Manage");
  await press(page, "Remove Google Gemini key");
  await press(page, "Cancel");
  expect(await stored(page, "geminiSaved")).toBe("yes");
  await press(page, "Remove Google Gemini key");
  await press(page, "Remove key");
  await expect(page.getByText("Saved Google Gemini key removed.")).toBeVisible();
  expect(await stored(page, "geminiSaved")).toBeNull();
  await choose(page, "openrouter");
  await expect(model).toHaveValue("google/gemini-3.1-flash-lite");
  await expect(page.getByText("Key saved")).toBeVisible();
  await press(page, "Manage");
  await press(page, "Remove OpenRouter key");
  await press(page, "Remove key");
  await expect(page.getByRole("button", { name: "Test voice" })).toHaveCount(0);
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("a saved key that cannot be opened blocks requests until a successful retry", async ({
  page,
}) => {
  await openDesktop(page, { mac: false });
  await settings(page);
  await choose(page, "openrouter");
  await press(page, "Add key");
  await expect(page.getByText("Key saved")).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("locked", "yes"));
  await page.reload();
  await settings(page);
  await expect(page.getByRole("alert")).toContainText("Allow access");
  await expect(page.getByRole("button", { name: "Test voice" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add key" })).toHaveCount(0);
  expect(await stored(page, "openrouterRestores")).toBe("1");
  await page.evaluate(() => sessionStorage.removeItem("locked"));
  await press(page, "Try again");
  await expect(page.getByRole("button", { name: "Test voice" })).toBeEnabled();
  expect(await stored(page, "openrouterRestores")).toBe("2");
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("local setup supports cancellation, installation, stopping a sample and removal without keys", async ({
  page,
}) => {
  await openDesktop(page, { firstRun: true });
  await choose(page, "local");
  await page.evaluate(() => sessionStorage.setItem("delayLocalVoice", "yes"));
  await press(page, "Download voice");
  await expect(page.getByRole("progressbar", { name: "Local voice download" })).toBeVisible();
  await press(page, "Cancel download");
  await expect(page.getByRole("button", { name: "Download voice" })).toBeEnabled();
  await page.evaluate(() => sessionStorage.removeItem("delayLocalVoice"));
  await press(page, "Download voice");
  await expect(page.getByRole("button", { name: "Remove local voice" })).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("conversationDelay", "speech"));
  await press(page, "Test voice");
  await press(page, "Play sample");
  await expect(page.getByRole("dialog")).toContainText("Playing sample");
  await press(page, "Stop test");
  await expect.poll(() => stored(page, "conversationState")).toBe("ended");
  await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await press(page, "Remove local voice");
  await press(page, "Keep voice");
  expect(await stored(page, "localVoice")).toBe("installed");
  await press(page, "Remove local voice");
  await press(page, "Remove download");
  await expect(page.getByRole("button", { name: "Download voice" })).toBeVisible();
  await page.getByLabel("Conversation model").selectOption("qwen3:4b-instruct");
  await expect(page.getByText("ollama pull qwen3:4b-instruct")).toBeVisible();
  await press(page, "Get Ollama");
  expect(await stored(page, "providerPage")).toBe("ollama");
  await press(page, "How to turn off cloud features");
  expect(await stored(page, "providerPage")).toBe("ollamaPrivacy");
  for (const key of [
    "provider_status",
    "set_provider_key",
    "remove_provider_key",
    "openaiRestores",
    "micStarts",
    "sends",
  ])
    expect(await stored(page, key)).toBeNull();
});

test("changing partners keeps the chosen model and never retries a failed paid check", async ({
  page,
}) => {
  await openDesktop(page, { mac: true });
  await press(page, "Set up AI conversations");
  await choose(page, "openai");
  const model = page.getByLabel("Conversation model");
  await model.selectOption("gpt-realtime-2.1");
  await press(page, "Add key");
  await expect(page.getByText("Key saved")).toBeVisible();
  await choose(page, "local");
  await model.selectOption("qwen2.5:1.5b");
  await expect(page.getByText(/This smaller model can miss corrections/)).toBeVisible();
  await expect(page.getByText("Key saved")).toHaveCount(0);
  await choose(page, "openai");
  await expect(model).toHaveValue("gpt-realtime-2.1");
  await expect(page.getByText("Key saved")).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("conversationFailure", "reply"));
  await press(page, "Test voice");
  await press(page, "Run paid test");
  await expect(page.getByRole("alert")).toContainText("could not reply");
  await press(page, "Cancel");
  await choose(page, "local");
  await expect(model).toHaveValue("qwen2.5:1.5b");
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("1");
  expect(await stored(page, "set_provider_key")).toBe("1");
});
