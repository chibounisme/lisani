import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { stored } from "./features";

async function selectOpenAI(page: Page) {
  await press(page, "Settings");
  await press(page, "Providers");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
}

test("saving and deselecting a partner keeps its key without a conversation", async ({ page }) => {
  await openDesktop(page, { mac: true });
  await selectOpenAI(page);
  await press(page, "Add key");
  await expect(page.getByText("Key saved", { exact: true })).toBeVisible();
  await page.reload();
  await selectOpenAI(page);
  await expect(page.getByText("Key saved", { exact: true })).toBeVisible();
  expect(await stored(page, "openaiRestores")).toBe("1");
  await page.getByRole("switch", { name: "Use OpenAI" }).uncheck();
  await page.reload();
  await press(page, "Settings");
  await press(page, "Providers");
  await press(page, "Saved keys");
  await expect(page.getByRole("button", { name: "Replace OpenAI key" })).toBeVisible();
  expect(await stored(page, "openaiRestores")).toBe("1");
  await press(page, "Saved keys");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await expect(page.getByText("Key saved", { exact: true })).toBeVisible();
  expect(await stored(page, "openaiRestores")).toBe("2");
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("opening Manage does not retry a locked partner key", async ({ page }) => {
  await openDesktop(page);
  await selectOpenAI(page);
  await press(page, "Add key");
  await expect(page.getByText("Key saved")).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("locked", "yes"));
  await page.reload();
  await selectOpenAI(page);
  await expect(page.getByRole("alert")).toContainText("Allow access");
  await press(page, "Manage");
  await expect(page.getByRole("region", { name: "Saved keys" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Manage" })).toBeFocused();
  await expect(page.getByRole("alert")).toContainText("Allow access");
  expect(await stored(page, "openaiRestores")).toBe("1");
  await page.evaluate(() => sessionStorage.removeItem("locked"));
  await press(page, "Try again");
  await press(page, "Conversation");
  await expect(page.getByRole("button", { name: "Test voice" })).toBeEnabled();
  expect(await stored(page, "openaiRestores")).toBe("2");
});

test("a cancelled or failed add leaves no key and the form keeps secrets out of the page", async ({
  page,
}) => {
  await openDesktop(page);
  await selectOpenAI(page);
  const add = page.getByRole("button", { name: "Add key" });
  await page.evaluate(() => sessionStorage.setItem("cancelKey", "yes"));
  await add.click();
  await expect(add).toBeEnabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.evaluate(() => {
    sessionStorage.removeItem("cancelKey");
    sessionStorage.setItem("keyError", "Couldn’t save your key on this device. Try again.");
  });
  await add.click();
  await expect(page.getByRole("alert")).toContainText("Couldn’t save");
  await expect(page.locator("input[type=password]")).toHaveCount(0);
  expect(await stored(page, "openaiSaved")).toBeNull();
  await page.evaluate(() => sessionStorage.removeItem("keyError"));
  await add.click();
  await expect(page.getByText("Key saved")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("cancelling or failing a replacement keeps the previous key usable", async ({ page }) => {
  await openDesktop(page);
  await selectOpenAI(page);
  await press(page, "Add key");
  const revision = () => page.evaluate(() => window.openaiRevision());
  const original = await revision();
  expect(original).toBeDefined();
  await press(page, "Manage");
  const keys = page.getByRole("region", { name: "Saved keys" });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(keys.locator("input, textarea")).toHaveCount(0);
  await expect(keys.getByRole("button", { name: /show|copy|reveal/i })).toHaveCount(0);
  await page.evaluate(() => sessionStorage.setItem("cancelKey", "yes"));
  await press(page, "Replace OpenAI key");
  await expect(keys).toBeVisible();
  await expect(keys.getByRole("alert")).toHaveCount(0);
  expect(await revision()).toBe(original);
  await page.evaluate(() => {
    sessionStorage.removeItem("cancelKey");
    sessionStorage.setItem("keyError", "Unexpected sk-fictional-error");
  });
  await press(page, "Replace OpenAI key");
  await expect(keys.getByRole("alert")).toContainText("Couldn’t update");
  await expect(page.locator("body")).not.toContainText("fictional-error");
  expect(await revision()).toBe(original);
  await press(page, "Manage");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.evaluate(() => sessionStorage.removeItem("keyError"));
  await press(page, "Manage");
  await press(page, "Replace OpenAI key");
  await expect(keys).toHaveCount(0);
  expect(await revision()).not.toBe(original);
  await expect(page.getByText("OpenAI key replaced.")).toBeVisible();
});

test("a disconnected key can be removed in Providers without loading it or enabling OpenAI", async ({
  page,
}) => {
  await openDesktop(page, { mac: false });
  await expect(page.getByRole("button", { name: "Settings", exact: true })).toBeVisible();
  await page.evaluate(() => {
    sessionStorage.setItem("openaiSaved", "yes");
    localStorage.setItem(
      "lisani.preferences.v1",
      JSON.stringify({
        rememberKey: false,
        partner: { provider: "local" },
      }),
    );
  });
  await page.reload();
  await press(page, "Settings");
  await expect(page.getByRole("button", { name: "Saved keys" })).toHaveCount(0);
  await press(page, "Providers");
  expect(await stored(page, "provider_status")).toBeNull();
  await press(page, "Saved keys");
  const keys = page.getByRole("region", { name: "Saved keys" });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(keys.getByRole("button", { name: "Replace OpenAI key" })).toBeVisible();
  expect(await stored(page, "provider_status")).toBe("1");
  await press(page, "Remove OpenAI key");
  const removal = keys.getByRole("group", { name: /Remove the OpenAI key/ });
  await expect(removal).toContainText("conversations with OpenAI");
  await expect(removal).toContainText("won’t affect other apps");
  await expect(removal.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(keys.getByRole("button", { name: "Remove OpenAI key" })).toBeFocused();
  expect(await stored(page, "remove_provider_key")).toBeNull();
  await press(page, "Remove OpenAI key");
  await page.evaluate(() => sessionStorage.setItem("refuseRemove", "yes"));
  await press(page, "Remove key");
  await expect(keys.getByRole("alert")).toContainText("Couldn’t remove");
  await expect(removal.getByRole("button", { name: "Cancel" })).toBeFocused();
  expect(await stored(page, "openaiSaved")).toBe("yes");
  await press(page, "Cancel");
  await expect(keys.getByRole("alert")).toHaveCount(0);
  await press(page, "Remove OpenAI key");
  await page.evaluate(() => sessionStorage.removeItem("refuseRemove"));
  await press(page, "Remove key");
  await expect(keys).toHaveCount(0);
  expect(await stored(page, "openaiSaved")).toBeNull();
  await expect(page.getByRole("switch", { name: "Use OpenAI" })).not.toBeChecked();
  expect(await stored(page, "set_provider_key")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await page.reload();
  await selectOpenAI(page);
  await expect(page.getByRole("button", { name: "Add key" })).toBeEnabled();
  expect(await stored(page, "openaiRestores")).toBeNull();
});

test("an inspection failure is distinct from an empty list and can be retried", async ({
  page,
}) => {
  await openDesktop(page);
  await page.evaluate(() => sessionStorage.setItem("keyCheckError", "yes"));
  await press(page, "Settings");
  await press(page, "Providers");
  await press(page, "Saved keys");
  await expect(page.getByRole("alert")).toContainText("Couldn’t check");
  await expect(page.getByText("No saved keys")).toHaveCount(0);
  await page.evaluate(() => sessionStorage.removeItem("keyCheckError"));
  await press(page, "Try again");
  await expect(page.getByText("No saved keys")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await press(page, "Saved keys");
  await page.evaluate(() => sessionStorage.setItem("openaiSaved", "yes"));
  await press(page, "Saved keys");
  await expect(page.getByRole("button", { name: "Replace OpenAI key" })).toBeVisible();
  expect(await stored(page, "openaiRestores")).toBeNull();
  await press(page, "Saved keys");
  await page.evaluate(() => sessionStorage.removeItem("openaiSaved"));
  await press(page, "Saved keys");
  await expect(page.getByText("No saved keys")).toBeVisible();
});

test("a late key check cannot restore a key after switching OpenAI off", async ({ page }) => {
  await openDesktop(page);
  await press(page, "Settings");
  await press(page, "Providers");
  await page.evaluate(() => {
    sessionStorage.setItem("openaiSaved", "yes");
    sessionStorage.setItem("delayKeyCheck", "yes");
  });
  const partner = page.getByRole("switch", { name: "Use OpenAI" });
  await partner.check();
  await expect.poll(() => stored(page, "delayKeyCheck")).toBe("pending");
  await partner.uncheck();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-key-check")));
  await expect(partner).not.toBeChecked();
  await expect(page.getByText("Key saved")).toHaveCount(0);
  expect(await stored(page, "openaiRestores")).toBeNull();
  await partner.check();
  await press(page, "Conversation");
  await expect(page.getByRole("button", { name: "Test voice" })).toBeVisible();
  expect(await stored(page, "openaiRestores")).toBe("1");
});

test("Manage keeps Providers open when cancelling or confirming key removal", async ({ page }) => {
  await openDesktop(page);
  const draft = page.getByRole("textbox", { name: "What do you want to say?" });
  await draft.fill("Ask for a later call.");
  await press(page, "Start rehearsing");
  const setup = page.getByRole("region", { name: "Providers", exact: true });
  await setup.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Add key");
  await press(page, "Manage");
  await press(page, "Remove OpenAI key");
  await page.keyboard.press("Escape");
  await expect(setup.getByRole("button", { name: "Remove OpenAI key" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(setup.getByRole("button", { name: "Manage" })).toBeFocused();
  expect(await stored(page, "remove_provider_key")).toBeNull();
  await press(page, "Manage");
  await press(page, "Remove OpenAI key");
  await press(page, "Remove key");
  await expect(setup.getByRole("button", { name: "Add key" })).toBeFocused();
  expect(await stored(page, "remove_provider_key")).toBe("1");
  await page.keyboard.press("Escape");
  await expect(draft).toBeFocused();
  await expect(draft).toHaveValue("Ask for a later call.");
  expect(await stored(page, "conversationStarts")).toBeNull();
});
