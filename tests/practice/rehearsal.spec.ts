import { expect, test } from "@playwright/test";
import { choices } from "../../src/conversation/scenarios";
import { begin, hangUp, openRehearsal, ready, reply } from "../support/conversation";
import { openDesktop, press } from "../support/desktop";
import { command, stored } from "../support/features";
import { list, set, settle } from "../support/sessions";

test("selecting a scenario stays private and cancelling connection restores focus", async ({
  page,
}) => {
  await openDesktop(page);
  await command(page, "rehearsal");
  const radio = page.getByRole("radio");
  await expect(radio).toHaveCount(6);
  await expect(radio.first()).toBeFocused();
  await expect(page.getByRole("button", { name: "Start", exact: true })).toBeEnabled();
  await expect(page.getByRole("radio", { name: "Just talk" })).toBeChecked();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByText("Review scene")).toHaveCount(0);
  await page.keyboard.press("Space");
  await expect(radio.first()).toBeChecked();
  await page.keyboard.press("ArrowDown");
  await expect(radio.nth(1)).toBeChecked();
  await expect(page.getByRole("button", { name: "Start", exact: true })).toBeEnabled();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await stored(page, "sceneShared")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBeNull();
  expect(await stored(page, "studio")).toBeNull();
  await press(page, "Start");
  await expect(page.getByRole("dialog", { name: "Connect to OpenAI" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Open settings" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(radio.nth(1)).toBeFocused();
  for (const key of ["provider_status", "micStarts", "sceneShared", "conversationStarts"])
    expect(await stored(page, key)).toBeNull();
});

for (const { en, scene } of choices) {
  test(`Start begins one call with the chosen scenario: ${en}`, async ({ page }) => {
    await page.setViewportSize({ width: 760, height: 580 });
    await ready(page);
    const option = page.getByRole("radio", { name: en });
    await option.check();
    await expect(page.getByRole("button", { name: "Start", exact: true })).toBeInViewport({
      ratio: 1,
    });
    await begin(page);
    await expect(page.getByRole("textbox")).toHaveCount(0);
    await expect(page.locator(".call-header strong")).toHaveText(en);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await stored(page, "conversationStarts")).toBe("1");
    expect(JSON.parse((await stored(page, "sceneShared")) ?? "null")).toEqual(scene);
    await expect.poll(() => stored(page, "micStarts")).toBe("1");
    await hangUp(page);
    await press(page, "Practice");
    await expect(option).toBeChecked();
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(scene.situation);
  });
}

test("connecting before a practice only saves the provider choice on Start", async ({ page }) => {
  await openDesktop(page);
  await openRehearsal(page);
  await press(page, "Start");
  await press(page, "Connect");
  await expect(page.getByRole("button", { name: "Start", exact: true })).toBeEnabled();
  await press(page, "Cancel");
  await expect(page.getByRole("radio", { name: "Ask your manager for more time" })).toBeFocused();
  expect(await stored(page, "conversationStarts")).toBeNull();
  expect(await stored(page, "openaiSaved")).toBe("yes");
  await press(page, "Settings");
  await expect(page.getByRole("button", { name: "Connect", exact: true })).toBeEnabled();
  await openRehearsal(page);
  await press(page, "Start");
  await press(page, "Connect");
  await begin(page);
  expect(await stored(page, "set_provider_key")).toBe("1");
  await hangUp(page);
  await press(page, "Settings");
  await expect(page.getByRole("button", { name: "Disconnect" })).toBeEnabled();
});

test("a busy studio keeps the selection and waits for an explicit retry", async ({ page }) => {
  await ready(page);
  const option = page.getByRole("radio", { name: "Order a coffee" });
  await option.check();
  await page.evaluate(() => sessionStorage.setItem("refuseBegin", "1"));
  await press(page, "Start");
  await expect(page.getByRole("alert")).toContainText("Finish your current recording first");
  await expect(option).toBeChecked();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await page.evaluate(() => sessionStorage.removeItem("refuseBegin"));
  await begin(page);
  expect(await stored(page, "sceneShared")).toContain("Barista");
  await expect.poll(() => stored(page, "micStarts")).toBe("1");
});

test("trying again keeps earlier answers without asking the speaker to re-enter a prompt", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await hangUp(page);
  const first = await settle(page);
  await press(page, "Practice");
  await expect(page.getByRole("radio", { name: "Ask your manager for more time" })).toBeChecked();
  await begin(page);
  expect(await stored(page, "conversationStarts")).toBe("2");
  await set(page, "finalReading", "Could I have one more day?");
  await reply(page);
  await hangUp(page);
  const second = await settle(page);
  expect(second.id).not.toBe(first.id);
  expect(second.scene).toEqual(first.scene);
  expect(await list(page)).toHaveLength(2);
  await press(page, "Back to history");
  for (const [index, words] of [/one more day/, /checkout/].entries()) {
    await page.locator(".library-open").nth(index).click();
    await expect(page.locator('.exchange[data-speaker="you"] .spoken')).toContainText(words);
    await expect(page.getByRole("button", { name: "Play conversation" })).toBeEnabled();
    await press(page, "Back to history");
  }
});
