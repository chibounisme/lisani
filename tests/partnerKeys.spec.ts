import { expect, type Page, test } from "@playwright/test";
import { begin, ready } from "./conversation";
import { press } from "./desktop";
import { stored } from "./features";

async function voiceSetup(page: Page) {
  await ready(page);
  await press(page, "Settings");
  await press(page, "Conversation");
}

test("voice test and key removal each have their own Cancel action", async ({ page }) => {
  await voiceSetup(page);
  const cancel = page.getByRole("button", { name: "Cancel", exact: true });
  await press(page, "Test voice");
  await expect(cancel).toBeFocused();
  await press(page, "Cancel");
  await expect(page.getByRole("button", { name: "Test voice" })).toBeFocused();
  await press(page, "AI settings");
  await press(page, "Manage");
  await press(page, "Remove OpenAI key");
  await expect(cancel).toHaveCount(1);
  await expect(cancel).toBeFocused();
  await expect(page.getByRole("button", { name: "Play sample" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Test voice" })).toHaveCount(0);

  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Remove OpenAI key" })).toBeFocused();
  await expect(cancel).toHaveCount(1);
  await cancel.click();
  await expect(cancel).toHaveCount(0);
  expect(await stored(page, "remove_provider_key")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("a late voice sample cannot replace a key removal decision", async ({ page }) => {
  await voiceSetup(page);
  await page.evaluate(() => sessionStorage.setItem("conversationDelay", "reply"));
  await press(page, "Test voice");
  await press(page, "Play sample");
  await expect.poll(() => stored(page, "conversationState")).toBe("waiting");
  await press(page, "Stop test");
  await press(page, "AI settings");
  await press(page, "Manage");
  await press(page, "Remove OpenAI key");
  await expect.poll(() => stored(page, "conversationEnds")).toBe("1");
  await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await press(page, "Cancel");
  await press(page, "Cancel");
  await press(page, "Conversation");
  await expect(page.getByRole("button", { name: "Test voice" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a failed key lookup leaves the call unstarted after leaving key removal", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("locked", "yes"));
  await ready(page);
  await press(page, "Start");
  await press(page, "Open settings");
  await press(page, "Manage");
  await press(page, "Remove OpenAI key");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.evaluate(() => sessionStorage.setItem("keyCheckError", "yes"));
  await press(page, "Try again");
  await expect(page.getByRole("alert")).toContainText("Couldn’t check");
  await expect(page.getByRole("button", { name: "Start" })).toBeDisabled();
  await press(page, "Cancel");
  await expect(page.getByRole("radio", { name: "Ask your manager for more time" })).toBeChecked();
  expect(await stored(page, "conversationStarts")).toBeNull();
  expect(await stored(page, "remove_provider_key")).toBeNull();
});

test("only the native key prompt can cancel while a replacement is pending", async ({ page }) => {
  await ready(page);
  await begin(page);
  await press(page, "Call settings");
  await press(page, "AI settings");
  await press(page, "Manage");
  await page.evaluate(() => {
    const call = window.conversation;
    window.conversation = (cmd, args) =>
      cmd === "set_provider_key"
        ? new Promise((resolve) =>
            window.addEventListener("cancel-key-dialog", () => resolve(null), { once: true }),
          )
        : call(cmd, args);
  });
  await press(page, "Replace OpenAI key");
  const cancel = page.getByRole("button", { name: "Cancel", exact: true });
  await expect(cancel).toBeDisabled();
  await expect(page.getByRole("button", { name: "Start again" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(cancel).toBeDisabled();
  await page.evaluate(() => window.dispatchEvent(new Event("cancel-key-dialog")));
  await expect(page.getByRole("button", { name: "Replace OpenAI key" })).toBeEnabled();
  await page.keyboard.press("Escape");
  await cancel.click();
  await expect(page.getByRole("button", { name: "Call settings" })).toBeFocused();
});
