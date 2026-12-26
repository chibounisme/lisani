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
  await expect(page.getByRole("dialog", { name: "Connect to OpenAI" })).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("Allow access");
  await press(page, "Manage");
  await press(page, "Remove OpenAI key");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.evaluate(() => sessionStorage.setItem("keyCheckError", "yes"));
  await press(page, "Try again");
  await expect(page.getByRole("alert")).toContainText("Couldn’t check");
  await expect(page.getByRole("button", { name: "Start" })).toHaveCount(0);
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

async function rejectNextKey(page: Page) {
  await page.evaluate(() => {
    const invoke = window.conversation;
    window.conversation = (cmd, args) => {
      if (cmd !== "live_offer") return invoke(cmd, args);
      window.conversation = invoke;
      return Promise.reject("OpenAI rejected the key. Check your key in Settings.");
    };
  });
}

test("a rejected key can be replaced without losing the scenario or starting a paid retry", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await ready(page);
  await rejectNextKey(page);
  await press(page, "Start");
  const connect = page.getByRole("dialog", { name: "Connect to OpenAI" });
  await expect(connect.getByRole("alert")).toContainText("rejected this API key");
  const scene = await stored(page, "sceneShared");
  const revision = await page.evaluate(() => window.openaiRevision());
  await page.evaluate(() => sessionStorage.setItem("cancelKey", "yes"));
  await press(page, "Replace key");
  await expect(connect.getByRole("button", { name: "Replace key" })).toBeEnabled();
  expect(await page.evaluate(() => window.openaiRevision())).toBe(revision);
  await page.evaluate(() => sessionStorage.removeItem("cancelKey"));
  await press(page, "Replace key");
  const scenario = page.getByRole("dialog", { name: "Ask your manager for more time" });
  await expect(scenario.getByRole("button", { name: "Start" })).toBeEnabled();
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "micStarts")).toBeNull();
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("2");
  expect(await stored(page, "sceneShared")).toBe(scene);
  expect(await page.evaluate(() => window.openaiRevision())).not.toBe(revision);
});

test("a rejected voice sample offers key replacement in AI settings", async ({ page }) => {
  await voiceSetup(page);
  await rejectNextKey(page);
  await press(page, "Test voice");
  await press(page, "Play sample");
  await expect(page.getByRole("alert")).toContainText("rejected the key");
  await expect(page.getByRole("button", { name: "Play sample" })).toHaveCount(0);
  await press(page, "Cancel");
  await press(page, "AI settings");
  await expect(page.getByRole("button", { name: "Replace key" })).toBeEnabled();
  await press(page, "Disconnect");
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "micStarts")).toBeNull();
});

test("leaving practice during a key lookup cannot open a late key prompt", async ({ page }) => {
  await ready(page, { provider: "off" });
  await page.evaluate(() => {
    sessionStorage.removeItem("openaiSaved");
    sessionStorage.setItem("delayKeyCheck", "yes");
  });
  await press(page, "Start");
  await press(page, "Connect");
  await expect.poll(() => stored(page, "delayKeyCheck")).toBe("pending");
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-key-check")));
  await expect(page.getByRole("radio", { name: "Ask your manager for more time" })).toBeChecked();
  expect(await stored(page, "set_provider_key")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBeNull();
});
