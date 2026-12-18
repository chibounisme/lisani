import { expect, test } from "@playwright/test";
import { introduce, openDesktop, press } from "./desktop";
import { enlargeText, stored } from "./features";
import { connect, enterKey } from "./onboarding";

test("the profile stays local and is saved only on completion", async ({ page }) => {
  await openDesktop(page, { firstRun: true });
  await expect(page.locator(".welcome .app-logo")).toHaveCSS("animation-name", "none");
  await press(page, "Get started");
  const name = page.getByRole("textbox", { name: "Name" });
  const gender = page.getByRole("combobox", { name: "Gender" });
  const next = page.getByRole("button", { name: "Continue" });
  await expect(page.locator("form input, form select")).toHaveCount(2);
  await press(page, "العربية");
  await expect(page.getByRole("textbox")).toHaveCSS("direction", "rtl");
  await press(page, "English");
  await name.fill("Noor");
  await expect(next).toBeDisabled();
  await gender.selectOption("woman");
  await name.fill("   ");
  await expect(next).toBeDisabled();
  await name.fill("  نور Mira  ");
  await name.press("Enter");
  await press(page, "Back");
  await expect(name).toHaveValue("  نور Mira  ");
  await expect(gender).toHaveValue("woman");
  await next.click();
  await connect(page);
  await expect(page.locator("h1 bdi")).toHaveText("نور Mira");
  expect(await stored(page, "profile")).toBeNull();
  await press(page, "Start call");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
  expect(JSON.parse((await stored(page, "profile")) ?? "null")).toEqual({
    name: "نور Mira",
    gender: "woman",
  });
  for (const key of ["conversationSetup", "sceneShared"]) {
    const sent = await stored(page, key);
    expect(sent).toBeTruthy();
    expect(sent).not.toMatch(/Mira|نور|woman|gender/);
  }
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("Mira");
  expect(await page.evaluate(() => document.activeViewTransition)).toBeFalsy();
});

test("the language switch stays in its corner and preserves a masked key", async ({ page }) => {
  await openDesktop(page, { firstRun: true });
  const languages = page.locator(".welcome-language");
  const position = await languages.boundingBox();
  await introduce(page);
  await enterKey(page);
  const field = page.locator('input[type="password"]');
  const length = () => field.evaluate((input: HTMLInputElement) => input.value.length);
  const filled = await length();
  expect(filled).toBeGreaterThan(0);
  expect(await languages.boundingBox()).toEqual(position);
  await press(page, "العربية");
  await expect(field).toHaveAccessibleName("مفتاح OpenAI API");
  expect(await length()).toBe(filled);
  await press(page, "English");
  expect(await languages.boundingBox()).toEqual(position);
  await press(page, "Continue");
  await expect(page.getByRole("button", { name: "Start call" })).toBeEnabled();
  expect(await languages.boundingBox()).toEqual(position);
  expect(await stored(page, "save_onboarding_key")).toBe("1");
  await press(page, "Start call");
  await expect(page.getByRole("heading", { name: /introduce yourself/ })).toBeVisible();
  await press(page, "End conversation");
  await expect(page.locator(".today")).toBeVisible();
  await expect(page.getByText("Key saved")).toHaveCount(0);
});

test("the opening plays once and every step flows directly into the first conversation", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.querySelector(".sidebar, .today, .scene-preview"))
        sessionStorage.setItem("detour", "yes");
    }).observe(document, { childList: true, subtree: true });
    document.addEventListener("animationstart", (event) => {
      const name = event.animationName;
      if (["welcome-mark", "wave-lift", "page-in"].includes(name))
        sessionStorage.setItem(name, String(Number(sessionStorage.getItem(name)) + 1));
    });
  });
  await openDesktop(page, { firstRun: true });
  await expect.poll(() => stored(page, "welcome-mark")).toBe("1");
  let count = 0;
  async function advance(action: string) {
    await press(page, action);
    count++;
    await expect.poll(() => stored(page, "page-in")).toBe(String(count));
    await page.evaluate(async () => {
      await document.activeViewTransition?.finished;
    });
    await expect(page.locator(".app-logo")).toBeVisible();
  }
  await advance("Get started");
  await expect(page.getByRole("button", { name: "Back" })).toHaveCount(0);
  await expect(page.locator(".onboarding .surface")).toHaveCount(0);
  await page.getByRole("textbox", { name: "Name" }).fill("Mira");
  await page.getByRole("combobox", { name: "Gender" }).selectOption("undisclosed");
  await advance("Continue");
  await advance("Back");
  await advance("Continue");
  await enterKey(page);
  await advance("Continue");
  await page.evaluate(() => sessionStorage.setItem("conversationDelay", "opening"));
  await advance("Start call");
  await expect(page.getByText("Waiting for reply…")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
  await expect(page.getByRole("heading", { name: /introduce yourself/ })).toBeFocused();
  expect(await stored(page, "welcome-mark")).toBe("1");
  expect(await stored(page, "wave-lift")).toBe("1");
  expect(await stored(page, "detour")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "micStarts")).toBeNull();
});

test("high contrast keeps the key action visible and a long name fits a small window", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await page.emulateMedia({ colorScheme: "light", contrast: "more" });
  await openDesktop(page, { firstRun: true, mac: true });
  await enlargeText(page);
  const name = `نور ${"M".repeat(56)}`;
  await introduce(page, name);
  const input = page.getByLabel("OpenAI API key");
  await expect(input).toBeInViewport({ ratio: 1 });
  await expect(input).toHaveCSS("border-top-width", "0px");
  await connect(page);
  await expect(page.locator("h1 bdi")).toHaveText(name);
  expect(await page.locator(".intro-body").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await expect(page.getByRole("button", { name: "Finish setup" })).toBeInViewport({ ratio: 1 });
});

test("a legacy transcript model with no recognizer can be changed during setup", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "lisani.preferences.v1",
      JSON.stringify({ partner: { openai: "gpt-6-luna" } }),
    );
  });
  await openDesktop(page, { firstRun: true, speech: "unavailable" });
  await introduce(page);
  await connect(page);
  await expect(page.getByRole("button", { name: "Start call" })).toBeDisabled();
  await page.getByLabel("Conversation model").selectOption("gpt-realtime-2.1-mini");
  await expect(page.getByText(/receives your scene and submitted recordings/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Start call" })).toHaveCount(0);
  await press(page, "Continue");
  await press(page, "Finish setup");
  await expect(page.locator(".today")).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBeNull();
});
