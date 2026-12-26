import { expect, type Page, test } from "@playwright/test";
import { ready } from "./conversation";
import { openDesktop, press } from "./desktop";
import { command, enlargeText } from "./features";

async function watchUpdates(page: Page, delay: "check_update" | "install_update") {
  await page.evaluate((delay) => {
    const bridge: {
      invoke: (command: string, args: Record<string, unknown>) => Promise<unknown>;
    } = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = bridge.invoke.bind(bridge);
    bridge.invoke = async (command, args) => {
      if (command === "check_update" || command === "install_update") {
        sessionStorage.setItem(command, String(Number(sessionStorage.getItem(command)) + 1));
        if (command === "install_update")
          sessionStorage.setItem("installing", String(args.version));
        if (command === delay) {
          await new Promise<void>((resolve) =>
            window.addEventListener("finish-update", () => resolve(), { once: true }),
          );
        }
      }
      return invoke(command, args);
    };
  }, delay);
}

test("General includes the theme alongside the microphone and keeps partner settings separate", async ({
  page,
}) => {
  await openDesktop(page);
  await press(page, "Settings");
  const microphone = page.getByRole("combobox", { name: "Microphone" });
  const theme = page.getByRole("group", { name: "Appearance" });
  const keys = page.getByRole("button", { name: "Saved keys" });
  const language = page.getByLabel("Language", { exact: true });
  await expect(microphone).toBeVisible();
  await expect(keys).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Appearance" })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Larger text" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Practice", exact: true })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Show my transcript" })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Ask to save after practice" })).toHaveCount(0);
  await expect(theme.getByRole("button", { name: "System", pressed: true })).toBeVisible();
  await theme.getByRole("button", { name: "Dark" }).press("Enter");

  await press(page, "AI settings");
  await expect(keys).toBeVisible();
  await expect(language).toHaveCount(0);
  await expect(theme).toHaveCount(0);
  await press(page, "Conversation");
  await expect(keys).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Use OpenAI" })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Show review after a call" })).toHaveCount(0);
  await language.selectOption("French");
  await expect(page.getByRole("button", { name: "Test voice" })).toHaveCount(0);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await press(page, "Settings");
  await expect(microphone).toBeVisible();
  await expect(theme.getByRole("button", { name: "Dark", pressed: true })).toBeVisible();
  await press(page, "Conversation");
  await expect(language).toHaveValue("French");
  expect(await page.evaluate(() => sessionStorage.getItem("provider_status"))).toBeNull();
});

test("obsolete preferences are dropped without losing the saved theme", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "lisani.preferences.v1",
      JSON.stringify({
        largeText: true,
        theme: "dark",
        captions: false,
        history: false,
        partner: { review: false, language: "French" },
      }),
    );
  });
  await openDesktop(page);
  await press(page, "Settings");
  await expect(page.locator("html")).toHaveCSS("font-size", "15px");
  await expect(page.getByRole("button", { name: "Dark", pressed: true })).toBeVisible();
  await press(page, "Light");
  const saved = await page.evaluate(() => localStorage.getItem("lisani.preferences.v1"));
  const settings = JSON.parse(saved ?? "{}");
  expect(settings).toMatchObject({ theme: "light", partner: { language: "French" } });
  expect(settings).not.toHaveProperty("largeText");
  expect(settings).not.toHaveProperty("captions");
  expect(settings).not.toHaveProperty("history");
  expect(settings.partner).not.toHaveProperty("review");
});

test("About Lisani shows only the installed version on a local build", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  await press(page, "Settings");
  await enlargeText(page);
  await expect(page.getByRole("button", { name: "Privacy" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Updates" })).toHaveCount(0);
  await expect(page.locator(".settings").getByText("About Lisani")).toHaveCount(0);
  const about = page.getByRole("button", { name: "Help", exact: true });
  await expect(about).toBeInViewport({ ratio: 1 });
  await about.press("Enter");
  await press(page, "About Lisani");
  const main = page.getByRole("main");
  await expect(main.getByRole("button", { name: "About Lisani", pressed: true })).toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(main.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(main.getByText("0.1.0", { exact: true })).toBeVisible();
  await expect(main).not.toContainText(/local build|install a newer build/i);
  await expect(main.getByRole("button", { name: "Check for updates" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(about).toBeFocused();
  await expect(page.getByRole("button", { name: "General", pressed: true })).toBeVisible();
});

test("the application menu opens the same About page with a hidden sidebar", async ({ page }) => {
  await openDesktop(page, { mac: true });
  await command(page, "sidebar");
  await command(page, "about");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Help" })).toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(main.getByText("0.1.0", { exact: true })).toBeVisible();
  await command(page, "about");
  await expect(main.getByRole("heading", { name: "Help" })).toHaveCount(1);
  await press(page, "Back to Practice");
  await expect(page.getByRole("navigation")).toHaveCount(0);
});

test("returning from help restores the selected scenario and scroll before the microphone check", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page, {}, { denied: true, mac: true });
  const draft = page.getByRole("radio", { name: "Ask your manager for more time" });
  await page.locator("html").evaluate((el) => el.style.setProperty("font-size", "36px"));
  await draft.focus();
  const main = page.getByRole("main");
  const scroll = await main.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
    return el.scrollTop;
  });
  expect(scroll).toBeGreaterThan(0);
  await command(page, "shortcuts");
  await expect(page.getByRole("heading", { name: "Help" })).toBeFocused();
  await command(page, "about");
  await press(page, "Back to Practice");
  await expect(draft).toBeFocused();
  await expect(draft).toBeChecked();
  const restored = await main.evaluate(
    (el) =>
      new Promise<number>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(el.scrollTop)));
      }),
  );
  expect(restored).toBe(scroll);
  await enlargeText(page);
  await press(page, "Start");
  const access = page.getByRole("button", { name: "Open System Settings" });
  await expect(access).toBeVisible();
  const cancel = page.getByRole("button", { name: "Cancel" });
  await expect(cancel).toBeFocused();
  await command(page, "shortcuts");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(draft).toBeFocused();
});

test("review notes, decline an update and retry after verification fails", async ({ page }) => {
  await openDesktop(page, { updates: "available" });
  await watchUpdates(page, "install_update");
  await press(page, "Settings");
  await press(page, "Help");
  await press(page, "About Lisani");
  await expect(page.getByRole("button", { name: "Check for updates" })).toBeEnabled();
  expect(await page.evaluate(() => sessionStorage.getItem("check_update"))).toBeNull();
  await press(page, "Check for updates");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByText("Release notes").click();
  await expect(page.getByText("Fixes microphone selection.")).toBeVisible();
  await press(page, "Later");
  await expect(page.getByText("Fixes microphone selection.")).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("install_update"))).toBeNull();
  await press(page, "Check for updates");
  await press(page, "Install and restart");
  await expect(page.getByRole("progressbar", { name: "Installing update" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Back to Settings" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await command(page, "rehearsal");
  await expect(page.getByRole("button", { name: "Practice" })).toBeDisabled();
  await expect(page.getByRole("progressbar", { name: "Installing update" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("installing"))).toBe("0.1.1");
  expect(await page.evaluate(() => sessionStorage.getItem("install_update"))).toBe("1");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-update")));
  await expect(page.getByRole("alert")).toContainText("verify the update");
  await expect(page.getByRole("button", { name: "Back to Settings" })).toBeEnabled();
  await press(page, "Check for updates");
  await page.getByText("Release notes").click();
  await expect(page.getByText("Fixes microphone selection.")).toBeVisible();
});

test("reopening About cannot start two concurrent checks", async ({ page }) => {
  await openDesktop(page, { updates: "current" });
  await watchUpdates(page, "check_update");
  await press(page, "Settings");
  await press(page, "Help");
  await press(page, "About Lisani");
  await expect(page.getByText(/up to date/)).toHaveCount(0);
  await press(page, "Check for updates");
  await expect(page.getByRole("button", { name: "Checking…" })).toBeDisabled();
  await press(page, "Back to Settings");
  await press(page, "Help");
  await press(page, "About Lisani");
  await press(page, "Check for updates");
  await expect(page.getByRole("button", { name: "Checking…" })).toBeDisabled();
  expect(await page.evaluate(() => sessionStorage.getItem("check_update"))).toBe("1");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-update")));
  await expect(page.getByText(/up to date/)).toBeVisible();
});
