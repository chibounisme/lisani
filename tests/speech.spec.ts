import { expect, test } from "@playwright/test";
import { begin, ready, reply } from "./conversation";
import { openDesktop, press } from "./desktop";
import { stored } from "./features";

test("granting system access preserves an earlier choice to disable recognition", async ({
  page,
}) => {
  await openDesktop(page, { speech: "permission" });
  await page.evaluate(() =>
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ english: false })),
  );
  await page.reload();
  await press(page, "Settings");
  expect(await stored(page, "speechPrompt")).toBeNull();
  await press(page, "Allow English speech recognition");
  const captions = page.getByRole("switch", { name: "Live captions" });
  await expect(captions).toBeVisible();
  await expect(captions).not.toBeChecked();
  await captions.check();
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("lisani.preferences.v1") ?? "{}"),
  );
  expect(saved.captions).toBe(true);
  expect(saved).not.toHaveProperty("english");
});

test("declining system speech access keeps the scene private and leaves voice models available", async ({
  page,
}) => {
  await openDesktop(page, { speech: "permission" });
  await page.evaluate(() => sessionStorage.setItem("denySpeech", "yes"));
  const draft = page.getByRole("textbox", { name: "What do you want to say?" });
  await draft.fill("Change a meeting.");
  await press(page, "Set up AI partner");
  await expect(page.getByRole("region", { name: "Providers", exact: true })).toBeVisible();
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Add key");
  await page.getByLabel("Conversation model").selectOption("gpt-6-luna");
  expect(await stored(page, "speechPrompt")).toBeNull();
  await press(page, "Allow English speech recognition");
  await expect(page.getByText(/Allow speech recognition in System Settings/)).toBeVisible();
  await press(page, "Back to Today");
  await expect(draft).toBeFocused();
  await press(page, "Start rehearsing");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByLabel("Conversation model")).toHaveValue("gpt-6-luna");
  expect(await stored(page, "conversationStarts")).toBeNull();
  expect(await stored(page, "sceneShared")).toBeNull();
  expect(await stored(page, "micStarts")).toBeNull();
  await page.getByLabel("Conversation model").selectOption("gpt-realtime-2.1");
  await page.keyboard.press("Escape");
  await expect(draft).toBeFocused();
  await expect(draft).toHaveValue("Change a meeting.");
  await press(page, "Start rehearsing");
  await reply(page);
  await press(page, "End conversation");
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  expect(await stored(page, "preview")).toBeNull();
  expect(await stored(page, "transcribed")).toBeNull();
});

test("a saved text partner never falls back to uploading voice when recognition is unavailable", async ({
  page,
}) => {
  await ready(page, { openai: "gpt-6-luna" }, { speech: "unavailable" });
  await press(page, "Start conversation");
  await expect(page.getByText(/needs on-device English speech recognition/)).toBeVisible();
  expect(await stored(page, "sceneShared")).toBeNull();
  await press(page, "Done");
  await press(page, "End practice");
  await press(page, "Settings");
  await expect(page.getByRole("switch", { name: "Live captions" })).toHaveCount(0);
  expect(await stored(page, "speechPrompt")).toBeNull();
});

test("switching captions off skips live and final recognition for voice partners", async ({
  page,
}) => {
  await ready(page);
  await press(page, "End practice");
  await press(page, "Settings");
  await page.getByRole("switch", { name: "Live captions" }).uncheck();
  await press(page, "Practice");
  await page.getByRole("button", { name: /Job interview/ }).click();
  await begin(page);
  await reply(page);
  await press(page, "End conversation");
  await press(page, "Timing and delivery");
  await expect(page.getByText("13.2 s")).toBeVisible();
  expect(await stored(page, "preview")).toBeNull();
  expect(await stored(page, "transcribed")).toBeNull();
});
