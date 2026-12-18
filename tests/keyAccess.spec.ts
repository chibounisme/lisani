import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { stored } from "./features";

async function enableCoaching(page: Page) {
  await press(page, "Settings");
  await press(page, "Coaching");
  const toggle = page.getByRole("switch", { name: "Use OpenAI" });
  await toggle.check();
  return toggle;
}

test("one native action saves a key without a request and turning coaching off keeps it", async ({
  page,
}) => {
  await openDesktop(page, { mac: true });
  const toggle = await enableCoaching(page);
  await expect(page.getByRole("button", { name: "Add key" })).toBeVisible();
  await expect(page.getByText(/Keychain|until I quit|Use saved key/)).toHaveCount(0);
  await press(page, "Add key");
  await expect(page.getByText("Key saved", { exact: true })).toBeVisible();
  await page.reload();
  await enableCoaching(page);
  await expect(page.getByText("Check access")).toBeVisible();
  await expect(page.getByText("Key saved", { exact: true })).toBeVisible();
  expect(await stored(page, "openaiRestores")).toBe("1");
  expect(await stored(page, "check_openai_model")).toBeNull();
  await toggle.uncheck();
  await page.reload();
  await press(page, "Settings");
  await press(page, "Providers");
  await press(page, "Saved keys");
  await expect(page.getByRole("button", { name: "Replace OpenAI key" })).toBeVisible();
  expect(await stored(page, "openaiRestores")).toBe("1");
  await press(page, "Saved keys");
  await press(page, "Coaching");
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await expect(page.getByText("Check access")).toBeVisible();
  await expect(page.getByText("Key saved", { exact: true })).toBeVisible();
  expect(await stored(page, "openaiRestores")).toBe("2");
});

test("opening Manage does not retry a locked key shared by coaching and conversation", async ({
  page,
}) => {
  await openDesktop(page);
  await enableCoaching(page);
  await press(page, "Add key");
  await press(page, "Providers");
  await page.getByLabel("Conversation partner").selectOption("openai");
  await press(page, "Conversation");
  const voice = page.getByRole("button", { name: "Test voice" });
  await expect(voice).toBeEnabled();
  await page.evaluate(() => sessionStorage.setItem("locked", "yes"));
  await page.reload();
  await enableCoaching(page);
  await expect(page.getByRole("alert")).toContainText("Allow access");
  await expect(page.getByText("Check access")).toHaveCount(0);
  await press(page, "Manage");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Manage" })).toBeFocused();
  await press(page, "Providers");
  await expect(page.getByRole("alert")).toContainText("Allow access");
  await press(page, "Conversation");
  await expect(voice).toHaveCount(0);
  expect(await stored(page, "openaiRestores")).toBe("1");
  await press(page, "Providers");
  await page.evaluate(() => sessionStorage.removeItem("locked"));
  await press(page, "Try again");
  await press(page, "Conversation");
  await expect(voice).toBeEnabled();
  await press(page, "Coaching");
  await expect(page.getByText("Check access")).toBeVisible();
  expect(await stored(page, "openaiRestores")).toBe("2");
});

test("a cancelled or failed add leaves no key and the form keeps secrets out of the page", async ({
  page,
}) => {
  await openDesktop(page);
  await enableCoaching(page);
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
  await expect(page.getByText("Check access")).toHaveCount(0);
  await expect(page.locator("input[type=password]")).toHaveCount(0);
  expect(await stored(page, "openaiSaved")).toBeNull();
  await page.evaluate(() => sessionStorage.removeItem("keyError"));
  await add.click();
  await expect(page.getByText("Key saved")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("cancelling or failing a replacement keeps the previous key usable", async ({ page }) => {
  await openDesktop(page);
  await enableCoaching(page);
  await press(page, "Add key");
  const revision = () => page.evaluate(() => window.openaiRevision());
  const original = await revision();
  expect(original).toBeDefined();
  await press(page, "Manage");
  const keys = page.getByRole("region", { name: "Saved keys" });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(keys).toContainText("Conversations, coaching and transcription");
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
  await page.getByText("Check access").click();
  await press(page, "Check model");
  await expect(page.getByText(/Model found/)).toBeVisible();
  await page.evaluate(() => sessionStorage.removeItem("keyError"));
  await press(page, "Manage");
  await press(page, "Replace OpenAI key");
  await expect(keys).toHaveCount(0);
  expect(await revision()).not.toBe(original);
  await expect(page.getByText(/Model found/)).toHaveCount(0);
  await expect(page.getByText("OpenAI key replaced.")).toBeVisible();
});

test("Providers lists disconnected keys without switching partners or loading them", async ({
  page,
}) => {
  await openDesktop(page, { mac: false });
  await expect(page.getByRole("button", { name: "Settings", exact: true })).toBeVisible();
  await page.evaluate(() => {
    sessionStorage.setItem("openaiSaved", "yes");
    sessionStorage.setItem("geminiSaved", "yes");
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
  await expect(keys.getByRole("button", { name: "Replace Google Gemini key" })).toBeVisible();
  await expect(keys).not.toContainText("OpenRouter");
  await press(page, "Remove OpenAI key");
  const removal = keys.getByRole("group", { name: /Remove the OpenAI key/ });
  await expect(removal).toContainText("coaching and transcription");
  await expect(removal).toContainText("won’t affect other apps");
  await expect(removal.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(keys.getByRole("button", { name: "Remove OpenAI key" })).toBeFocused();
  expect(await stored(page, "remove_provider_key")).toBeNull();
  await press(page, "Remove OpenAI key");
  await page.evaluate(() => sessionStorage.setItem("refuseRemove", "yes"));
  await press(page, "Remove key");
  await expect(removal.getByRole("alert")).toContainText("Couldn’t remove");
  await expect(removal.getByRole("button", { name: "Cancel" })).toBeFocused();
  expect(await stored(page, "openaiSaved")).toBe("yes");
  await press(page, "Cancel");
  await expect(keys.getByRole("alert")).toHaveCount(0);
  await press(page, "Remove OpenAI key");
  await page.evaluate(() => sessionStorage.removeItem("refuseRemove"));
  await press(page, "Remove key");
  await expect(keys).toHaveCount(0);
  expect(await stored(page, "openaiSaved")).toBeNull();
  expect(await stored(page, "geminiSaved")).toBe("yes");
  await expect(page.getByLabel("Conversation partner")).toHaveValue("off");
  await press(page, "Coaching");
  await expect(page.getByRole("switch", { name: "Use OpenAI" })).not.toBeChecked();
  expect(await stored(page, "set_provider_key")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBeNull();
  await page.reload();
  await enableCoaching(page);
  await expect(page.getByRole("button", { name: "Add key" })).toBeEnabled();
  expect(await stored(page, "openaiRestores")).toBeNull();
});

test("an inspection failure is distinct from an empty list and can be retried", async ({
  page,
}) => {
  await openDesktop(page);
  await page.evaluate(() => sessionStorage.setItem("keyCheckError", "gemini"));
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
  await page.evaluate(() => sessionStorage.setItem("geminiSaved", "yes"));
  await press(page, "Saved keys");
  await expect(page.getByRole("button", { name: "Replace Google Gemini key" })).toBeVisible();
  expect(await stored(page, "geminiRestores")).toBeNull();
  await press(page, "Saved keys");
  await page.evaluate(() => sessionStorage.removeItem("geminiSaved"));
  await press(page, "Saved keys");
  await expect(page.getByText("No saved keys")).toBeVisible();
});

test("a late key check cannot activate a provider after leaving the provider unselected", async ({
  page,
}) => {
  await openDesktop(page);
  await press(page, "Set up AI partner");
  await page.evaluate(() => {
    sessionStorage.setItem("openrouterSaved", "yes");
    sessionStorage.setItem("delayKeyCheck", "openrouter");
  });
  const partner = page.getByRole("combobox", { name: "Conversation partner" });
  await partner.selectOption("openrouter");
  await expect.poll(() => stored(page, "delayKeyCheck")).toBe("pending");
  await partner.selectOption("off");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-key-check")));
  await expect(partner).toHaveValue("off");
  await expect(page.getByText("Key saved")).toHaveCount(0);
  expect(await stored(page, "openrouterRestores")).toBeNull();
  await partner.selectOption("openrouter");
  await press(page, "Conversation");
  await expect(page.getByRole("button", { name: "Test voice" })).toBeVisible();
  expect(await stored(page, "openrouterRestores")).toBe("1");
});
