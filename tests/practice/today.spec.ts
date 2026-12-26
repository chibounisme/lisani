import { expect, test } from "@playwright/test";
import { begin, hangUp, ready } from "../support/conversation";
import { openDesktop, press } from "../support/desktop";
import { command, stored } from "../support/features";

test("settings and a breathing break preserve the scenario without sharing it", async ({
  page,
}) => {
  await ready(page);
  await press(page, "Settings");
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

test("the background waves stay on Practice and pause for keyboard focus", async ({ page }) => {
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
  await expect(waves).toHaveCount(0);
  await expect(page.locator(".breath-wave canvas")).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await press(page, "Practice");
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
  await expect(page.getByRole("meter")).toBeVisible();
  await expect.poll(() => stored(page, "conversationState")).toBe("waiting");
  expect(await stored(page, "conversationStarts")).toBe("1");
  await hangUp(page);
  await press(page, "Practice");
  await page.evaluate(() => {
    sessionStorage.removeItem("conversationDelay");
    sessionStorage.setItem("conversationText", "How can I help?");
  });
  await page.getByRole("radio", { name: "Order a coffee" }).check();
  await press(page, "Start");
  const prompt = page
    .getByRole("group", { name: "Partner", exact: true })
    .getByText("How can I help?");
  await expect(prompt).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
  await expect(prompt).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("2");
  await expect.poll(() => stored(page, "micStarts")).toBe("2");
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
    await press(page, "History");
    await press(page, "New practice");
    await expect(page.getByRole("radio").first()).toBeFocused();
    expect(await stored(page, "transitionStarted")).toBeNull();
  });
}
