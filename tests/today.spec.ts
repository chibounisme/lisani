import { expect, test } from "@playwright/test";
import { begin, hangUp, ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, stored } from "./features";

test("the first practice needs one selection, with no draft or partner step", async ({ page }) => {
  await openDesktop(page);
  const start = page.getByRole("button", { name: "Start", exact: true });
  await expect(start).toBeDisabled();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByRole("radio")).toHaveCount(5);
  const coffee = page.getByRole("radio", { name: "Order a coffee" });
  await coffee.focus();
  await page.keyboard.press("Space");
  await expect(start).toBeEnabled();
  expect(await stored(page, "studio")).toBeNull();
  await start.click();
  await expect(page.getByRole("dialog", { name: "Connect to OpenAI" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Open settings" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(coffee).toBeFocused();
  for (const key of ["provider_status", "micStarts", "sceneShared", "conversationStarts"])
    expect(await stored(page, key)).toBeNull();
});

test("each scenario starts in its assigned role and retains the selection on return", async ({
  page,
}) => {
  await ready(page);
  const roles = ["Barista", "Receptionist", "New coworker", "My manager", "Job interviewer"];
  for (const [index, listener] of roles.entries()) {
    const choice = page.getByRole("radio").nth(index);
    await choice.check();
    await begin(page);
    expect(JSON.parse((await stored(page, "sceneShared")) ?? "null")).toMatchObject({
      listener,
      situation: expect.any(String),
    });
    await hangUp(page);
    await expect(choice).toBeChecked();
  }
  expect(await stored(page, "conversationStarts")).toBe("5");
});

test("reconnecting preserves a private choice and requires an explicit Start", async ({
  page,
  context,
}) => {
  await ready(page);
  await context.setOffline(true);
  await expect(page.getByRole("heading", { name: "You’re offline" })).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await context.setOffline(false);
  await expect(page.getByRole("button", { name: "Start" })).toBeEnabled();
  expect(await stored(page, "conversationStarts")).toBeNull();
});

test("settings and a breathing break preserve the scenario without sharing it", async ({
  page,
}) => {
  await ready(page);
  await press(page, "Settings");
  await press(page, "AI settings");
  await expect(page.getByRole("button", { name: "Disconnect" })).toBeEnabled();
  await press(page, "Breathing");
  await command(page, "rehearsal");
  const selected = page.getByRole("radio", { name: "Ask your manager for more time" });
  await expect(selected).toBeFocused();
  await expect(selected).toBeChecked();
  expect(await stored(page, "sceneShared")).toBeNull();
  await begin(page);
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null").model).toBe(
    "gpt-live-1.2",
  );
});

test("only the practice and breathing pages animate waves and keyboard focus pauses them", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openDesktop(page);
  const waves = page.locator(".waves svg").first();
  await expect(waves).toHaveCSS("animation-play-state", "running");
  await page.keyboard.press("Tab");
  await page.getByRole("radio").first().focus();
  await expect(waves).toHaveCSS("animation-play-state", "paused");
  await press(page, "Usage");
  await expect(waves).toHaveCount(0);
  await press(page, "Breathing");
  await expect(waves).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(waves).toHaveCSS("animation-name", "none");
});

test("a double start and late opening cannot replace the next practice", async ({ page }) => {
  await ready(page);
  await page.evaluate(() => sessionStorage.setItem("conversationDelay", "opening"));
  await page.getByRole("button", { name: "Start", exact: true }).evaluate((button) => {
    if (button instanceof HTMLButtonElement) {
      button.click();
      button.click();
    }
  });
  await expect(page.getByText("Waiting for a reply…")).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("1");
  await hangUp(page);
  await page.evaluate(() => {
    sessionStorage.removeItem("conversationDelay");
    sessionStorage.setItem("conversationText", "How can I help?");
  });
  await page.getByRole("radio", { name: "Order a coffee" }).check();
  await press(page, "Start");
  const prompt = page.getByRole("heading", { name: "How can I help?" });
  await expect(prompt).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
  await expect(prompt).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("2");
  await expect.poll(() => stored(page, "micStarts")).toBe("1");
});

for (const mode of ["reduced motion", "no View Transitions API"]) {
  test(`New practice restores focus with ${mode}`, async ({ page }) => {
    if (mode === "no View Transitions API") {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.addInitScript(() => {
        Object.defineProperty(document, "startViewTransition", { value: undefined });
      });
    } else {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.addInitScript(() => {
        const start = document.startViewTransition.bind(document);
        document.startViewTransition = (update) => {
          sessionStorage.setItem("transitionStarted", "yes");
          return start(update);
        };
      });
    }
    await openDesktop(page);
    await press(page, "Progress");
    await press(page, "New practice");
    await expect(page.getByRole("radio").first()).toBeFocused();
    expect(await stored(page, "transitionStarted")).toBeNull();
  });
}
