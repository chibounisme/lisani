import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { command, stored } from "./features";

test("skipping the sample goes straight to the rehearsal form without recording", async ({
  page,
}) => {
  await openDesktop(page, { firstRun: true, denied: true, model: "missing" });
  await press(page, "Skip to Today");
  await expect(page.getByRole("heading", { name: "What do you want to say?" })).toBeVisible();
  await expect(page.locator("main .primary")).toHaveText("Start rehearsing");
  await press(page, "Start rehearsing");
  await expect(page.getByRole("textbox", { name: "What do you want to say?" })).toBeFocused();
  await expect(page.getByLabel("Who’s listening?")).toBeHidden();
  await expect(page.getByRole("button", { name: "Set up AI partner" })).toBeVisible();
  await expect(page.getByLabel("Conversation model")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /Start speaking|Start conversation|Record/ }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Start rehearsing" })).toBeVisible();
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("obsolete menu commands are inert, even with legacy local preferences", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "lisani.preferences.v1",
      JSON.stringify({
        partner: { provider: "local" },
        dictation: true,
        offline: true,
      }),
    ),
  );
  await openDesktop(page);
  for (const id of ["dictate", "pace", "read", "appointment", "record"]) await command(page, id);
  await expect(page.getByRole("button", { name: "Start rehearsing" })).toBeVisible();
  await command(page, "call");
  await press(page, "Set up AI partner");
  const partners = page.getByRole("region", { name: "Conversation partner" });
  await expect(partners.locator('button[aria-pressed="false"]')).toHaveText([
    "OpenAI",
    "Google Gemini",
    "OpenRouter",
  ]);
  await expect(partners.getByRole("button", { pressed: true })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /Start speaking|Switch to|Try offline/ }),
  ).toHaveCount(0);
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("opening settings to choose an input never records a sample", async ({ page }) => {
  await openDesktop(page, { denied: true });
  await press(page, "Settings");
  await expect(page.getByRole("alert")).toContainText("Microphone");
  await page.evaluate(() => {
    sessionStorage.setItem("granted", "yes");
    window.dispatchEvent(new Event("focus"));
  });
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.getByRole("combobox", { name: "Microphone" }).selectOption("usb");
  await expect(page.getByRole("button", { name: /Record|Test microphone|Dictation/ })).toHaveCount(
    0,
  );
  expect(await stored(page, "micStarts")).toBeNull();
});
