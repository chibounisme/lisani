import { expect, test } from "@playwright/test";
import { introduce, openDesktop, press } from "./desktop";
import { command, stored } from "./features";
import { connect, enterKey } from "./onboarding";

test("preferences, Escape and desktop commands cannot reveal another page during setup", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ firstRun: false }));
    new MutationObserver(() => {
      if (
        document.querySelector("nav, .today, main:not([data-page=onboarding]), .session, .breath")
      )
        sessionStorage.setItem("otherPage", "shown");
    }).observe(document, { childList: true, subtree: true });
  });
  await openDesktop(page, { firstRun: true });
  const welcome = page.getByRole("heading", { name: "Welcome to Lisani" });
  await expect(welcome).toBeFocused();
  await expect(page.getByRole("button", { name: /Skip|Finish setup|Back/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  for (const id of [
    "today",
    "practice",
    "progress",
    "usage",
    "settings",
    "call",
    "breath",
    "rehearsal",
    "sidebar",
    "about",
    "shortcuts",
  ]) {
    await command(page, id);
    await expect(welcome).toBeVisible();
  }
  await introduce(page);
  const key = page.getByRole("heading", { name: "Set up OpenAI" });
  await expect(key).toBeFocused();
  await enterKey(page);
  await command(page, "today");
  await press(page, "Continue");
  await command(page, "settings");
  const question = page.getByRole("heading", { name: "What would you like to practise?" });
  await expect(question).toBeFocused();
  const back = page.getByRole("button", { name: "Back", exact: true });
  await expect(back).toBeInViewport({ ratio: 1 });
  expect(
    await back.evaluate((button) => button.getBoundingClientRect().right < innerWidth / 2),
  ).toBe(true);
  await expect(page.getByRole("button", { name: "Finish setup" })).toBeEnabled();
  await command(page, "call");
  await expect(question).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(key).toBeFocused();
  await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
  await page.reload();
  await expect(welcome).toBeFocused();
  for (const name of [
    "otherPage",
    "studio",
    "conversationStarts",
    "openaiRestores",
    "setupComplete",
  ])
    expect(await stored(page, name)).toBeNull();
});

test("finishing requires a confirmed key and successful save, then survives a restart", async ({
  page,
}) => {
  await openDesktop(page, { firstRun: true });
  await introduce(page);
  const field = page.getByLabel("OpenAI API key", { exact: true });
  await expect(field).toHaveAttribute("type", "password");
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  await page.evaluate(() => sessionStorage.setItem("keyError", "Couldn’t save your key."));
  await connect(page);
  await expect(page.getByRole("alert")).toContainText("Couldn’t save your key");
  await expect(field).toHaveValue("");
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Finish setup" })).toHaveCount(0);
  await page.evaluate(() => sessionStorage.removeItem("keyError"));
  await connect(page);
  await page.evaluate(() => sessionStorage.setItem("refuseSetup", "yes"));
  await press(page, "Finish setup");
  await expect(page.getByRole("alert")).toHaveText("Couldn’t save setup.");
  await expect(page.locator(".sidebar, .today")).toHaveCount(0);
  expect(await stored(page, "studio")).toBeNull();
  expect(await stored(page, "setupComplete")).toBeNull();
  await page.evaluate(() => sessionStorage.removeItem("refuseSetup"));
  await press(page, "Finish setup");
  const today = page.getByRole("heading", { name: "What do you want to say?" });
  await expect(today).toBeVisible();
  await page.reload();
  await expect(today).toBeVisible();
  await press(page, "Settings");
  await expect(page.getByRole("button", { name: "Sample call and setup" })).toHaveCount(0);
  await press(page, "Providers");
  await press(page, "Manage");
  await press(page, "Remove OpenAI key");
  await press(page, "Remove key");
  await expect(page.getByRole("button", { name: "Add key" })).toBeVisible();
  await page.reload();
  await expect(today).toBeVisible();
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("remove a secret before finishing, or clear the optional draft", async ({ page }) => {
  await openDesktop(page, { firstRun: true });
  await introduce(page);
  await connect(page);
  const draft = page.getByRole("textbox", { name: "What would you like to practise?" });
  await draft.fill("Discuss a project.\nsk-fictional-key");
  await expect(page.getByRole("alert")).toContainText("Remove API keys");
  await expect(page.getByRole("button", { name: "Finish setup" })).toBeDisabled();
  await draft.clear();
  await press(page, "Finish setup");
  await expect(page.getByRole("textbox", { name: "What do you want to say?" })).toHaveValue("");
  expect(await stored(page, "conversationStarts")).toBeNull();
  expect(await stored(page, "micStarts")).toBeNull();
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
  for (const id of ["dictate", "pace", "read", "appointment", "record", "practice", "call"])
    await command(page, id);
  await expect(page.locator(".today")).toBeVisible();
  expect(await stored(page, "studio")).toBeNull();
  await page.getByRole("textbox").fill("Ask to move a meeting.");
  await press(page, "Review scene");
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
        JSON.stringify({
          partner: { provider, mode: "manual", openai: "gpt-realtime-2.1", openaiVoice: "cedar" },
        }),
      );
    }, provider);
    await openDesktop(page);
    const draft = page.getByRole("textbox", { name: "What do you want to say?" });
    await draft.fill("Ask to move a meeting.");
    await press(page, "Review scene");
    const partner = page.getByRole("textbox", { name: "Conversation partner" });
    await partner.fill("My manager");
    await press(page, "Set up AI partner");
    await expect(draft).toBeHidden();
    const enabled = page.getByRole("switch", { name: "Use OpenAI" });
    await expect(enabled).not.toBeChecked();
    expect(await stored(page, "provider_status")).toBeNull();
    expect(await stored(page, "set_provider_key")).toBeNull();
    expect(await stored(page, "remove_provider_key")).toBeNull();
    expect(await stored(page, "begin_conversation")).toBeNull();
    await enabled.check();
    await expect(page.getByText("GPT-Live 1.2", { exact: true })).toBeVisible();
    await expect.poll(() => stored(page, "openaiRestores")).toBe("1");
    await press(page, "Done");
    await expect(partner).toHaveValue("My manager");
    await expect(draft).toHaveValue("Ask to move a meeting.");
    expect(await stored(page, "sceneShared")).toBeNull();
    await expect(page.getByText(/microphone streams live/)).toHaveCount(0);
    await press(page, "Start conversation");
    await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
    expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null")).toEqual({
      model: "gpt-live-1.2",
      live: false,
      voice: "marin",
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
