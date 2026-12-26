import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "../support/desktop";
import { stored } from "../support/features";
import { connect } from "../support/onboarding";

async function noSession(page: Page) {
  for (const key of ["micStarts", "speechPrompt", "conversationStarts", "sceneShared", "studio"]) {
    expect(await stored(page, key)).toBeNull();
  }
}

test("first setup opens the preset list without sending or recording anything", async ({
  page,
}) => {
  await openDesktop(page, { firstRun: true, micAccess: "prompt" });
  await press(page, "Get started");
  await expect(page.getByRole("heading", { name: "Connect to OpenAI" })).toBeFocused();
  await expect(page.locator(".key-setup details, .onboarding .surface")).toHaveCount(0);
  await press(page, "Get an API key");
  expect(await stored(page, "providerPage")).toBe("openai");
  await expect(page.locator("input, textarea")).toHaveCount(1);
  const field = page.getByLabel("OpenAI API key", { exact: true });
  await expect(field).toHaveAttribute("type", "password");
  await expect(page.getByRole("button", { name: "Connect" })).toBeDisabled();
  await field.fill("invalid");
  await field.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Enter the full API key");
  await expect(field).toHaveValue("");
  await expect(page.getByRole("button", { name: "Allow microphone" })).toHaveCount(0);
  await connect(page);
  await expect(page.getByRole("button", { name: "Use OpenAI" })).toHaveCount(0);
  await expect(page.getByText("Key saved")).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(
    "sk-proj-",
  );
  await expect(page.getByRole("textbox")).toHaveCount(0);
  expect(await stored(page, "micPrompt")).toBeNull();
  await press(page, "Allow microphone");
  await page.getByLabel("Microphone", { exact: true }).selectOption("usb");
  await expect(page.getByRole("combobox")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Done" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Start call" })).toHaveCount(0);

  await noSession(page);
  await press(page, "Done");
  const today = page.getByRole("radio");
  await expect(today).toHaveCount(6);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start", exact: true })).toBeEnabled();
  await expect(page.getByRole("radio", { name: "Just talk" })).toBeChecked();
  expect(await stored(page, "setupComplete")).toBe("yes");
  expect(await stored(page, "checkInput")).toBeNull();
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(
    "my manager",
  );
  await noSession(page);
  await page.reload();
  await expect(today).toHaveCount(6);
});

test("a saved key needs explicit activation and a locked key cannot reach permission setup", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("openaiSaved", "yes"));
  await openDesktop(page, { firstRun: true, micAccess: "prompt" });
  await press(page, "Get started");
  await expect(page.getByText("Saved OpenAI key")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await press(page, "Get started");
  await expect(page.getByText("Saved OpenAI key")).toBeVisible();
  expect(await stored(page, "openaiRestores")).toBeNull();
  await page.evaluate(() => sessionStorage.setItem("locked", "yes"));
  await press(page, "Connect");
  await expect(page.getByRole("alert")).toContainText("Allow access");
  await expect(page.getByRole("button", { name: "Allow microphone" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Welcome to Lisani" })).toBeFocused();
  await press(page, "Get started");
  await page.evaluate(() => sessionStorage.removeItem("locked"));
  await press(page, "Connect");
  await expect(page.getByRole("button", { name: "Allow microphone" })).toBeVisible();
  await noSession(page);
});

test("permission denial can be fixed in Settings without starting a session", async ({ page }) => {
  await openDesktop(page, { firstRun: true, micAccess: "prompt" });
  await press(page, "Get started");
  await connect(page);
  await page.evaluate(() => sessionStorage.setItem("refusePermission", "yes"));
  await press(page, "Allow microphone");
  await expect(page.getByRole("button", { name: "Done", exact: true })).toHaveCount(0);
  await press(page, "Open System Settings");
  expect(await stored(page, "openedPrivacy")).toBe("yes");
  await page.evaluate(() => {
    sessionStorage.setItem("granted", "yes");
    window.dispatchEvent(new Event("focus"));
  });
  await press(page, "Done");
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
  await noSession(page);
});

test("a restricted microphone prevents setup from finishing", async ({ page }) => {
  await openDesktop(page, { firstRun: true, micAccess: "restricted" });
  await press(page, "Get started");
  await connect(page);
  await expect(page.getByRole("alert")).toContainText("restricted");
  await expect(
    page.getByRole("button", {
      name: /Allow microphone|Open System Settings|Done/,
    }),
  ).toHaveCount(0);
  await press(page, "Back");
  await expect(page.getByRole("heading", { name: "Connect to OpenAI" })).toBeFocused();
  await noSession(page);
});

test("an unknown permission requires a successful check for this input", async ({ page }) => {
  await openDesktop(page, { firstRun: true, micAccess: "unknown" });
  await press(page, "Get started");
  await connect(page);
  await page.evaluate(() => sessionStorage.setItem("checkFails", "yes"));
  await press(page, "Check microphone");
  await expect(page.getByText("Microphone access denied.")).toBeVisible();
  await page.evaluate(() => sessionStorage.removeItem("checkFails"));
  await press(page, "Check microphone");
  await expect(page.getByRole("button", { name: "Done", exact: true })).toBeEnabled();
  await page.getByLabel("Microphone", { exact: true }).selectOption("usb");
  await expect(page.getByRole("button", { name: "Done" })).toHaveCount(0);
  await press(page, "Check microphone");
  expect(await stored(page, "checkInput")).toBe("usb");
  await press(page, "Done");
  await expect(page.locator(".today")).toBeVisible();
  await noSession(page);
});

test("finishing offline opens the scenario picker after reconnecting", async ({
  page,
  context,
}) => {
  await openDesktop(page, { firstRun: true });
  await press(page, "Get started");
  await connect(page);
  await context.setOffline(true);
  await press(page, "Done");
  await expect(page.locator(".today")).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByRole("radio")).toHaveCount(6);
  await noSession(page);
});

test("revoked access hides Done when the window regains focus", async ({ page }) => {
  await openDesktop(page, { firstRun: true });
  await press(page, "Get started");
  await connect(page);
  const finish = page.getByRole("button", { name: "Done" });
  await expect(finish).toBeEnabled();
  await page.evaluate(() => {
    sessionStorage.setItem("micDenied", "yes");
    window.dispatchEvent(new Event("focus"));
  });
  await expect(page.getByRole("button", { name: "Open System Settings" })).toBeVisible();
  await expect(finish).toHaveCount(0);
  await noSession(page);
});

test("Back cancels a pending input check and ignores a late result", async ({ page }) => {
  await openDesktop(page, { firstRun: true, micAccess: "unknown" });
  await press(page, "Get started");
  await connect(page);
  await page.evaluate(() => sessionStorage.setItem("holdCheck", "yes"));
  await press(page, "Check microphone");
  await press(page, "Back");
  expect(await stored(page, "cancelledCheck")).toBe("yes");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-check")));
  await expect(page.getByRole("heading", { name: "Connect to OpenAI" })).toBeFocused();
  expect(await stored(page, "setupComplete")).toBeNull();
  await noSession(page);
});

test("Live needs no speech recognition permission after a legacy text preference", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "lisani.preferences.v1",
      JSON.stringify({
        firstRun: true,
        captions: false,
        partner: { openai: "gpt-6-luna" },
      }),
    ),
  );
  await openDesktop(page, { firstRun: true });
  await press(page, "Get started");
  await connect(page);
  expect(await stored(page, "speechPrompt")).toBeNull();
  await press(page, "Done");
  await expect(page.locator(".today")).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("going back during a microphone prompt ignores a late grant", async ({ page }) => {
  await openDesktop(page, { firstRun: true, micAccess: "prompt" });
  await press(page, "Get started");
  await connect(page);
  await page.evaluate(() => sessionStorage.setItem("holdPermission", "yes"));
  await press(page, "Allow microphone");
  await press(page, "Back");
  await page.evaluate(() => window.dispatchEvent(new Event("answer-permission")));
  await expect.poll(() => stored(page, "granted")).toBe("yes");
  await expect(page.getByRole("heading", { name: "Connect to OpenAI" })).toBeVisible();
  expect(await stored(page, "setupComplete")).toBeNull();
  await noSession(page);
});

test("leaving key entry ignores a late save and keeps the welcome screen open", async ({
  page,
}) => {
  await openDesktop(page, { firstRun: true });
  await press(page, "Get started");
  await page.evaluate(() => {
    const save = window.providerKey;
    window.providerKey = async (command, args) => {
      if (command === "save_onboarding_key")
        await new Promise<void>((resolve) => {
          window.addEventListener("unlock-store", () => resolve(), { once: true });
        });
      return save(command, args);
    };
  });
  await connect(page);
  await expect(page.locator('input[type="password"]')).toHaveValue("");
  await expect(page.getByRole("button", { name: "Connect" })).toBeDisabled();
  await press(page, "Back");
  await page.evaluate(() => window.dispatchEvent(new Event("unlock-store")));
  await expect.poll(() => stored(page, "openaiSaved")).toBe("yes");
  await expect(page.getByRole("heading", { name: "Welcome to Lisani" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Done" })).toHaveCount(0);
  expect(await stored(page, "setupComplete")).toBeNull();
  await noSession(page);
});
