import { expect, test } from "@playwright/test";
import { begin, ready, reply } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";

test("changing the voice requires confirmation and keeps the selected scenario", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  const scene = await stored(page, "sceneShared");
  await press(page, "Call settings");
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByText("Review scene")).toHaveCount(0);
  await page.getByLabel("Voice", { exact: true }).selectOption("gleam");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(page.getByText(/This change starts a new call/)).toBeVisible();
  expect(await stored(page, "conversationEnds")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBe("1");
  await expect(page.getByRole("meter")).toHaveCount(0);
  expect(await stored(page, "micStarts")).toBe("1");
  await press(page, "Start again");
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "micStarts")).toBe("2");
  expect(await stored(page, "conversationEnds")).toBe("1");
  expect(await stored(page, "conversationStarts")).toBe("2");
  expect(await stored(page, "sceneShared")).toBe(scene);
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null").voice).toBe("gleam");
});

test("cancel discards unsaved voice settings", async ({ page }) => {
  await ready(page);
  await begin(page);
  await press(page, "Call settings");
  const voice = page.getByLabel("Voice", { exact: true });
  await voice.selectOption("gleam");
  await press(page, "Cancel");
  await press(page, "Call settings");
  await expect(voice).toHaveValue("marin");
});

test("closing settings keeps the current call muted", async ({ page }) => {
  await ready(page, {}, { speech: "unavailable" });
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  const trigger = page.getByRole("button", { name: "Call settings" });
  await trigger.click();
  const panel = page.getByRole("dialog", { name: "Call settings" });
  await expect(panel).toBeVisible();
  await expect(
    panel.getByRole("combobox", { name: /Speaking speed|Difficulty|How to speak/ }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  await expect(page.getByRole("meter")).toHaveCount(0);
  expect(await stored(page, "micStarts")).toBe("1");
  expect(await stored(page, "conversationEnds")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBe("1");
  await trigger.click();
  await press(page, "AI settings");
  await expect(page.getByText("GPT-Live 1.2", { exact: true })).toBeVisible();
  await press(page, "Back");
  await expect(panel).toBeVisible();
  await panel.getByLabel("Microphone").selectOption("usb");
  await expect(panel.getByRole("switch", { name: "Show my transcript" })).toHaveCount(0);
  await expect(panel.getByRole("switch", { name: "Show review after a call" })).toHaveCount(0);
  await press(page, "Done");
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Microphone" })).toHaveValue("usb");
  await reply(page);
  expect(await stored(page, "conversationStarts")).toBe("1");
});
