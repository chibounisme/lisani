import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { command, stored } from "./features";

test("skipping the sample goes straight to the rehearsal form without recording", async ({
  page,
}) => {
  await openDesktop(page, { firstRun: true, denied: true, speech: "unavailable" });
  await press(page, "Skip to Today");
  await expect(page.getByRole("heading", { name: "What do you want to say?" })).toBeVisible();
  await expect(page.locator("main .primary")).toHaveText("Start rehearsing");
  await press(page, "Start rehearsing");
  await expect(page.getByRole("textbox", { name: "What do you want to say?" })).toBeFocused();
  await expect(page.getByLabel("Who’s listening?")).toBeHidden();
  await expect(page.getByRole("button", { name: "Set up AI partner" })).toBeVisible();
  await expect(page.getByRole("switch", { name: "Use OpenAI" })).toHaveCount(0);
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
  await expect(page.getByRole("switch", { name: "Use OpenAI" })).not.toBeChecked();
  await expect(page.getByLabel("Conversation model")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /Start speaking|Switch to|Try offline/ }),
  ).toHaveCount(0);
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBeNull();
});

for (const provider of ["gemini", "openrouter"]) {
  test(`a saved ${provider} selection leaves OpenAI off until the speaker opts in`, async ({
    page,
  }) => {
    await page.addInitScript((provider) => {
      sessionStorage.setItem("openaiSaved", "yes");
      localStorage.setItem(
        "lisani.preferences.v1",
        JSON.stringify({ partner: { provider, openai: "gpt-realtime-2.1", openaiVoice: "cedar" } }),
      );
    }, provider);
    await openDesktop(page);
    await expect(page.getByRole("button", { name: "Set up AI partner" })).toBeVisible();
    const draft = page.getByRole("textbox", { name: "What do you want to say?" });
    await draft.fill("Ask to move a meeting.");
    await press(page, "Start rehearsing");
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
    await expect(draft).toBeHidden();
    await expect(page.getByRole("button", { name: "Done" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Providers", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const enabled = page.getByRole("switch", { name: "Use OpenAI" });
    await expect(enabled).not.toBeChecked();
    expect(await stored(page, "provider_status")).toBeNull();
    expect(await stored(page, "set_provider_key")).toBeNull();
    expect(await stored(page, "remove_provider_key")).toBeNull();
    expect(await stored(page, "begin_conversation")).toBeNull();
    await enabled.check();
    await expect(page.getByLabel("Conversation model")).toHaveValue("gpt-realtime-2.1");
    await expect.poll(() => stored(page, "openaiRestores")).toBe("1");
    await press(page, "Back to Today");
    await expect(draft).toBeFocused();
    await expect(draft).toHaveValue("Ask to move a meeting.");
    await expect(page.getByRole("button", { name: "OpenAI settings" })).toBeVisible();
    expect(await stored(page, "sceneShared")).toBeNull();
    await press(page, "Start rehearsing");
    await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
    expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null")).toEqual({
      model: "gpt-realtime-2.1",
      voice: "cedar",
      language: "English",
      difficulty: "everyday",
      speed: 1,
      revision: expect.any(Number),
    });
    expect(await stored(page, "conversationStarts")).toBe("1");
    expect(await stored(page, "micStarts")).toBeNull();
  });
}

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
