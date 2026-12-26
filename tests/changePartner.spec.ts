import { expect, test } from "@playwright/test";
import { begin, hangUp, ready, reply } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";

test("old voice preferences are ignored across calls and Settings keeps the scenario", async ({
  page,
}) => {
  await ready(page, { openaiVoice: "gleam" });
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null").voice).toBe("marin");
  const scene = await stored(page, "sceneShared");
  await hangUp(page);
  await press(page, "Settings");
  await expect(page.getByRole("combobox", { name: "Voice", exact: true })).toHaveCount(0);
  await press(page, "Practice");
  await expect(page.getByRole("radio", { name: "Ask your manager for more time" })).toBeChecked();
  expect(await stored(page, "conversationEnds")).toBe("1");
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "micStarts")).toBe("1");
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "micStarts")).toBe("2");
  expect(await stored(page, "conversationStarts")).toBe("2");
  expect(await stored(page, "sceneShared")).toBe(scene);
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null").voice).toBe("marin");
});

test("calls have a single temporary microphone picker and no settings panel", async ({ page }) => {
  await ready(page, {}, { speech: "unavailable" });
  await press(page, "Settings");
  const defaultInput = page.getByRole("combobox", { name: "Default microphone" });
  await defaultInput.selectOption("internal");
  await press(page, "Practice");
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(page.getByRole("button", { name: "Call settings" })).toHaveCount(0);
  await expect(page.getByRole("combobox")).toHaveCount(1);
  const input = page.getByRole("combobox", { name: "Microphone", exact: true });
  await expect(input).toHaveValue("internal");
  await input.selectOption("usb");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  await expect(page.getByRole("meter")).toHaveCount(0);
  expect(await stored(page, "micStarts")).toBe("1");
  await reply(page);
  await expect(input).toHaveValue("usb");
  expect(await stored(page, "conversationStarts")).toBe("1");
  const settings = await page.evaluate(() => localStorage.getItem("lisani.preferences.v1"));
  expect(JSON.parse(settings ?? "{}").device).toBe("internal");
});
