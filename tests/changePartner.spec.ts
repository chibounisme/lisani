import { expect, test } from "@playwright/test";
import { begin, ready, reply } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";

test("a group cannot replace the active partner and a new role requires confirmation", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await press(page, "OpenAI settings");
  await page.getByText("Review scene").click();
  const listener = page.getByRole("textbox", { name: "Conversation partner" });
  const start = page.getByRole("button", { name: "Start conversation" });
  await expect(listener).toHaveValue("My manager");
  await listener.fill("Mira and Noor");
  await expect(listener).toHaveAttribute("aria-invalid", "true");
  await expect(start).toBeDisabled();
  await page.keyboard.press("ControlOrMeta+Enter");
  await listener.fill("Team lead");
  await expect(start).toBeEnabled();
  expect(await stored(page, "conversationEnds")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBe("1");
  await begin(page);
  expect(await stored(page, "conversationEnds")).toBe("1");
  expect(await stored(page, "conversationStarts")).toBe("2");
  expect(JSON.parse((await stored(page, "sceneShared")) ?? "null")).toEqual({
    listener: "Team lead",
    situation: "Ask my manager for one more day.",
  });
});

test("cancelling a partner change discards the selected Live voice", async ({ page }) => {
  await ready(page);
  await begin(page);
  async function chooseLiveVoice() {
    await press(page, "OpenAI settings");
    await page.getByText(/Voice and practice/).click();
    return page.getByLabel("Partner voice");
  }
  const voice = await chooseLiveVoice();
  await voice.selectOption("gleam");
  await press(page, "Cancel");
  await expect(await chooseLiveVoice()).toHaveValue("marin");
});

test("closing a model change keeps the active conversation and its microphone state", async ({
  page,
}) => {
  await ready(page, {}, { speech: "unavailable" });
  await begin(page);
  const trigger = page.getByRole("button", { name: "OpenAI settings" });
  await trigger.click();
  const panel = page.getByRole("region", { name: "Change partner" });
  const model = panel.getByText("GPT-Live 1.2", { exact: true });
  await expect(model).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "conversationEnds")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBe("1");
  await trigger.click();
  await expect(model).toBeVisible();
  await expect(page.getByRole("heading", { name: "Does Tuesday work for you?" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(panel).toBeVisible();
  await expect(page.getByRole("button", { name: "Start speaking" })).toHaveCount(0);
  await press(page, "Cancel");
  await expect(panel).toHaveCount(0);
  await reply(page);
  expect(await stored(page, "conversationStarts")).toBe("1");
});
