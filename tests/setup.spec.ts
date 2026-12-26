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
  await expect(page.getByRole("button", { name: /Skip|Done|Back/ })).toHaveCount(0);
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
  const key = page.getByRole("heading", { name: "Connect to OpenAI" });
  await expect(key).toBeFocused();
  await enterKey(page);
  await command(page, "today");
  await press(page, "Connect");
  await command(page, "settings");
  const question = page.getByRole("heading", { name: "Check your microphone" });
  await expect(question).toBeFocused();
  const back = page.getByRole("button", { name: "Back", exact: true });
  await expect(back).toBeInViewport({ ratio: 1 });
  expect(
    await back.evaluate((button) => button.getBoundingClientRect().right < innerWidth / 2),
  ).toBe(true);
  await expect(page.getByRole("button", { name: "Done" })).toBeEnabled();
  await command(page, "call");
  await expect(question).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(key).toBeFocused();
  await expect(page.getByRole("button", { name: "Connect" })).toBeEnabled();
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
  await expect(page.getByRole("button", { name: "Connect" })).toBeDisabled();
  await page.evaluate(() => sessionStorage.setItem("keyError", "Couldn’t save your key."));
  await connect(page);
  await expect(page.getByRole("alert")).toContainText("Couldn’t save your key");
  await expect(field).toHaveValue("");
  await expect(page.getByRole("button", { name: "Connect" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Done" })).toHaveCount(0);
  await page.evaluate(() => sessionStorage.removeItem("keyError"));
  await connect(page);
  await page.evaluate(() => sessionStorage.setItem("refuseSetup", "yes"));
  await press(page, "Done");
  await expect(page.getByRole("alert")).toHaveText("Couldn’t save setup.");
  await expect(page.locator(".sidebar, .today")).toHaveCount(0);
  expect(await stored(page, "studio")).toBeNull();
  expect(await stored(page, "setupComplete")).toBeNull();
  await page.evaluate(() => sessionStorage.removeItem("refuseSetup"));
  await press(page, "Done");
  const today = page.getByRole("heading", { name: "What would you like to practise?" });
  await expect(today).toBeVisible();
  await page.reload();
  await expect(today).toBeVisible();
  await press(page, "Settings");
  await expect(page.getByRole("button", { name: "Sample call and setup" })).toHaveCount(0);
  await press(page, "AI settings");
  await press(page, "Manage");
  await press(page, "Remove OpenAI key");
  await press(page, "Remove key");
  await expect(page.getByRole("button", { name: "Connect", exact: true })).toBeEnabled();
  await page.reload();
  await expect(today).toBeVisible();
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("profile rejects credentials and practice never asks for a draft", async ({ page }) => {
  await openDesktop(page, { firstRun: true });
  await press(page, "Get started");
  const name = page.getByRole("textbox", { name: "Name" });
  await name.fill("sk-fictional-key");
  await expect(page.getByRole("alert")).toContainText("Enter your name");
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  await name.fill("Mira");
  await press(page, "Continue");
  await connect(page);
  await press(page, "Done");
  await expect(page.getByRole("radio")).toHaveCount(5);
  await expect(page.getByRole("textbox")).toHaveCount(0);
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
  await page.getByRole("radio", { name: "Reschedule an appointment" }).check();
  await press(page, "Start");
  await expect(page.getByRole("button", { name: "Connect", exact: true })).toBeEnabled();
  expect(await stored(page, "provider_status")).toBeNull();
  await expect(page.getByLabel("Conversation model")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Record|Switch to|Try offline/ })).toHaveCount(0);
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
    await page.getByRole("radio", { name: "Ask your manager for more time" }).check();
    await press(page, "Start");
    const connectProvider = page.getByRole("button", { name: "Connect", exact: true });
    await expect(connectProvider).toBeEnabled();
    await expect(page.getByRole("textbox")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Start", exact: true })).toHaveCount(0);
    expect(await stored(page, "provider_status")).toBeNull();
    expect(await stored(page, "set_provider_key")).toBeNull();
    expect(await stored(page, "remove_provider_key")).toBeNull();
    expect(await stored(page, "begin_conversation")).toBeNull();
    await connectProvider.click();
    await expect(page.getByText("GPT-Live 1.2", { exact: true })).toBeVisible();
    await expect.poll(() => stored(page, "openaiRestores")).toBe("1");
    expect(await stored(page, "sceneShared")).toBeNull();
    await expect(page.getByText(/microphone streams live/)).toHaveCount(0);
    await press(page, "Start");
    await expect(page.getByRole("meter")).toBeVisible();
    expect(JSON.parse((await stored(page, "sceneShared")) ?? "null").listener).toBe("My manager");
    expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null")).toEqual({
      model: "gpt-live-1.2",
      live: true,
      voice: "marin",
      language: "English",
      difficulty: "everyday",
      speed: 1,
      revision: expect.any(Number),
    });
    expect(await stored(page, "conversationStarts")).toBe("1");
    expect(await stored(page, "micStarts")).toBe("1");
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
