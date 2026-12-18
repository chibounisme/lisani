import { expect, test } from "@playwright/test";
import { begin, ready } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";
import { mockVoices, uk, us } from "./voices";

test("cancelling a partner change discards the selected local voice", async ({ page }) => {
  await mockVoices(page, [us, uk]);
  await ready(page);
  await begin(page);
  async function chooseText() {
    await press(page, "Conversation settings");
    await page.getByLabel("Model and voice").click();
    await page.getByLabel("Conversation model").selectOption("gpt-6-luna");
    return page.getByLabel("English voice");
  }
  const voice = await chooseText();
  await voice.selectOption(uk.voiceURI);
  await press(page, "Cancel");
  await expect(await chooseText()).toHaveValue("");
});

test("closing a partner change keeps the active conversation, its provider and its microphone state", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  const trigger = page.getByRole("button", { name: "Conversation settings" });
  await trigger.click();
  const panel = page.getByRole("region", { name: "Change partner" });
  await panel.getByRole("button", { name: "Google Gemini" }).click();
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
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start speaking" })).toHaveCount(0);
  await press(page, "Cancel");
  await expect(panel).toHaveCount(0);
  await press(page, "Type a reply");
  await page.getByLabel("Your reply").fill("Could we meet on Thursday?");
  await press(page, "Send reply");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("1");
});
