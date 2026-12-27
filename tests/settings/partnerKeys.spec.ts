import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, ready, reply } from "../support/conversation";
import { press } from "../support/desktop";
import { stored } from "../support/features";

async function openSettings(page: Page) {
  await ready(page);
  await press(page, "Settings");
}

test("cancelling key removal returns focus to the saved key", async ({ page }) => {
  await openSettings(page);
  const cancel = page.getByRole("button", { name: "Cancel", exact: true });
  await press(page, "Manage");
  await press(page, "Remove OpenAI key");
  await expect(cancel).toHaveCount(1);
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Remove OpenAI key" })).toBeFocused();
  await expect(cancel).toHaveCount(1);
  await cancel.click();
  await expect(cancel).toHaveCount(0);
  expect(await stored(page, "remove_provider_key")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBeNull();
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
  await openSettings(page);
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
  await expect(page.getByRole("button", { name: "Manage" })).toBeFocused();
  expect(await stored(page, "conversationStarts")).toBeNull();
});

async function rejectNextKey(page: Page) {
  await page.evaluate(() => {
    const invoke = window.conversation;
    window.conversation = (cmd, args) => {
      if (cmd !== "live_offer") return invoke(cmd, args);
      window.conversation = invoke;
      return Promise.reject("error.rejectedKey");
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

test("Settings offers key replacement after a rejected call", async ({ page }) => {
  await ready(page);
  await rejectNextKey(page);
  await press(page, "Start");
  await expect(page.getByRole("alert")).toContainText("rejected this API key");
  await press(page, "Cancel");
  await press(page, "Settings");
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

test("replacing the key during an independent review stops the request without another call", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await page.evaluate(() => sessionStorage.setItem("reviewDelay", "0"));
  await hangUp(page);
  await expect.poll(() => stored(page, "reviewState")).toBe("waiting");
  await press(page, "Settings");
  await press(page, "Manage");
  await press(page, "Replace OpenAI key");
  await expect.poll(() => stored(page, "reviewState")).toBe("cancelled");
  await page.evaluate(() => window.dispatchEvent(new Event("review-continue")));
  await press(page, "Usage");
  await expect(page.locator(".usage-spend dd")).toHaveText("$0.05 (partial)");
  expect(await stored(page, "review_call")).toBe("1");
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "conversationEnds")).toBe("1");
});

test("a rejected review key leaves the recording available without a paid retry", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await page.evaluate(() => sessionStorage.setItem("reviewRejected", "0"));
  await hangUp(page);
  await expect(page.getByRole("region", { name: "Conversation timeline" })).toBeVisible();
  await expect(page.locator(".review-access [role=status]")).toHaveText("Review unavailable");
  await press(page, "Call details");
  const dialog = page.getByRole("dialog", { name: "Call details" });
  await expect(dialog).toContainText("Connect an OpenAI key in Settings");
  await expect(dialog.getByRole("button", { name: "Retry review" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Settings" }).click();
  await press(page, "Replace key");
  await expect(page.getByRole("button", { name: "Disconnect" })).toBeEnabled();
  await press(page, "History");
  await page.getByRole("button", { name: /^Ask your manager for more time/ }).click();
  await press(page, "Call details");
  await expect(page.getByRole("button", { name: "Retry review" })).toBeEnabled();
  expect(await stored(page, "review_call")).toBe("1");
  expect(await stored(page, "conversationStarts")).toBe("1");
});
