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

test("the paid voice check sends one fictional scene only after confirmation", async ({ page }) => {
  await openDesktop(page);
  await settings(page);
  await choose(page, "openai");
  await press(page, "Add key");
  await page.getByLabel("Model and voice").click();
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

test("changing partners keeps the chosen model and never retries a failed paid check", async ({
  page,
}) => {
  await openDesktop(page, { mac: true });
  await press(page, "Set up AI partner");
  const panel = page.getByRole("region", { name: "Conversation partner" });
  const pick = (name: string) => panel.getByRole("button", { name, exact: true }).click();
  await pick("OpenAI");
  await expect(panel.getByText(/OpenAI receives your scene|separate from ChatGPT/)).toHaveCount(0);
  const model = page.getByLabel("Conversation model");
  await page.getByLabel("Model and voice").click();
  await model.selectOption("gpt-realtime-2.1");
  await press(page, "Add key");
  await expect(page.getByText(/Key saved/)).toBeVisible();
  await pick("OpenRouter");
  await page.getByLabel("Model and voice").click();
  await model.selectOption("google/gemini-3.1-flash-lite");
  await expect(page.getByText(/Key saved/)).toHaveCount(0);
  await pick("OpenAI");
  await page.getByLabel("Model and voice").click();
  await expect(model).toHaveValue("gpt-realtime-2.1");
  await expect(page.getByText(/Key saved/)).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("conversationFailure", "reply"));
  await press(page, "Test voice");
  await press(page, "Run paid test");
  await expect(page.getByRole("alert")).toContainText("could not reply");
  await press(page, "Cancel");
  await pick("OpenRouter");
  await expect(model).toHaveValue("google/gemini-3.1-flash-lite");
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("1");
  expect(await stored(page, "set_provider_key")).toBe("1");
});
