import { expect, test } from "@playwright/test";
import { begin, ready, reply } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";
import { mockVoices, uk, us } from "./voices";

test("cancelling a partner change discards the selected local voice", async ({ page }) => {
  await mockVoices(page, [us, uk]);
  await ready(page);
  await begin(page);
  async function chooseLocalVoice() {
    await press(page, "OpenAI settings");
    await page.getByLabel("Conversation model").selectOption("gpt-6-luna");
    await page.getByText(/Voice and practice/).click();
    return page.getByLabel("English voice");
  }
  const voice = await chooseLocalVoice();
  await voice.selectOption(uk.voiceURI);
  await press(page, "Cancel");
  await expect(await chooseLocalVoice()).toHaveValue("");
});

test("closing a model change keeps the active conversation and its microphone state", async ({
  page,
}) => {
  await ready(page, {}, { speech: "unavailable" });
  await begin(page);
  const trigger = page.getByRole("button", { name: "OpenAI settings" });
  await trigger.click();
  const panel = page.getByRole("region", { name: "Change partner" });
  const model = panel.getByLabel("Conversation model");
  await model.selectOption("gpt-6-luna");
  await expect(panel.getByRole("button", { name: "Start conversation" })).toBeDisabled();
  await page.keyboard.press("ControlOrMeta+Enter");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "conversationEnds")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBe("1");
  await trigger.click();
  await expect(model).toHaveValue("gpt-realtime-2.1-mini");
  await expect(page.getByRole("heading", { name: "Does Tuesday work for you?" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(panel).toBeVisible();
  await expect(page.getByRole("button", { name: "Start speaking" })).toHaveCount(0);
  await press(page, "Cancel");
  await expect(panel).toHaveCount(0);
  await reply(page);
  expect(await stored(page, "conversationStarts")).toBe("1");
});
