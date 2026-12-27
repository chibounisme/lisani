import { expect, type Page, test } from "@playwright/test";
import { ready } from "../support/conversation";
import { openDesktop, press } from "../support/desktop";
import { command, enlargeText } from "../support/features";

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

test("Settings shows app, audio and provider controls together", async ({ page }) => {
  await openDesktop(page);
  await press(page, "Settings");
  const main = page.getByRole("main");
  const microphone = main.getByRole("combobox", { name: "Default microphone" });
  const theme = main.getByRole("group", { name: "Appearance" });
  await expect(main.getByRole("group", { name: "Settings sections" })).toHaveCount(0);
  await expect(main.getByRole("combobox")).toHaveCount(3);
  await expect(main.getByRole("combobox", { name: "App language" })).toHaveValue("en");
  await expect(microphone).toHaveValue("");
  await expect(main).not.toContainText(/Calls share your scenario|API charges may apply/);
  await expect(main.getByRole("button", { name: "Saved keys" })).toBeVisible();
  await expect(main.getByRole("button", { name: "Connect", exact: true })).toBeEnabled();
  await expect(main.getByRole("button", { name: "Preview voice" })).toHaveCount(0);
  await expect(main.getByRole("switch")).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Call options" })).toHaveCount(0);
  await expect(main).not.toContainText(/Include video in Astra reviews|Live tips|Compare costs/);
  await expect(main).not.toContainText(/Lisani saves both voices|OpenAI bills/);
  await expect(main.getByRole("combobox", { name: "Review model" })).toHaveValue("gpt-6.3-astra");
  await expect(main.getByRole("heading", { name: "Practice", exact: true })).toHaveCount(0);
  await expect(theme.getByRole("button", { name: "System", pressed: true })).toBeVisible();
  await theme.getByRole("button", { name: "Dark" }).press("Enter");
  await microphone.selectOption("usb");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await press(page, "Settings");
  await expect(microphone).toHaveValue("usb");
  await expect(main.getByRole("switch")).toHaveCount(0);
  await expect(theme.getByRole("button", { name: "Dark", pressed: true })).toBeVisible();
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
        reviewer: "gpt-live-1.2",
        history: false,
        partner: { review: false, language: "French", openaiVoice: "gleam" },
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
  expect(settings.theme).toBe("light");
  expect(settings.reviewer).toBe("gpt-6.3-astra");
  expect(settings.partner).not.toHaveProperty("language");
  expect(settings.partner).not.toHaveProperty("openaiVoice");
  expect(settings).not.toHaveProperty("largeText");
  expect(settings).not.toHaveProperty("captions");
  expect(settings).not.toHaveProperty("history");
  expect(settings.partner).not.toHaveProperty("review");
});

test("Help shows shortcuts and the installed version together on a local build", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  await press(page, "Settings");
  await enlargeText(page);
  await expect(page.getByRole("button", { name: "Privacy" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Updates" })).toHaveCount(0);
  await expect(page.locator(".settings").getByText("About Lisani")).toHaveCount(0);
  const help = page.getByRole("button", { name: "Help", exact: true });
  await expect(help).toBeInViewport({ ratio: 1 });
  await help.press("Enter");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Help" })).toBeFocused();
  await expect(main.getByRole("region", { name: "About Lisani" })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Keyboard shortcuts" })).toBeInViewport();
  await expect(main.getByRole("group", { name: "Help" })).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Back to Settings" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(main.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(main.getByText("0.1.0", { exact: true })).toBeVisible();
  await expect(main).not.toContainText(/local build|install a newer build/i);
  await expect(main.getByRole("button", { name: "Check for updates" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(help).toBeFocused();
  await expect(main.getByRole("heading", { name: "Settings" })).toBeVisible();
});

test("the application menu focuses About in Help with a hidden sidebar", async ({ page }) => {
  await openDesktop(page);
  await command(page, "sidebar");
  await command(page, "about");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Lisani" })).toBeFocused();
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
  await ready(page, {}, { denied: true });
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
  await expect(page.getByRole("heading", { name: "Keyboard shortcuts" })).toBeFocused();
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
  await expect(page.getByRole("button", { name: "Check for updates" })).toBeEnabled();
  expect(await page.evaluate(() => sessionStorage.getItem("check_update"))).toBeNull();
  await press(page, "Check for updates");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByText("Release notes").click();
  await expect(page.getByText("Fixes microphone selection.")).toBeVisible();
  await command(page, "shortcuts");
  await command(page, "about");
  await expect(page.getByText("Fixes microphone selection.")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("check_update"))).toBe("1");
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
  await expect(page.getByText(/up to date/)).toHaveCount(0);
  await press(page, "Check for updates");
  await expect(page.getByRole("button", { name: "Checking…" })).toBeDisabled();
  await press(page, "Back to Settings");
  await press(page, "Help");
  await press(page, "Check for updates");
  await expect(page.getByRole("button", { name: "Checking…" })).toBeDisabled();
  expect(await page.evaluate(() => sessionStorage.getItem("check_update"))).toBe("1");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-update")));
  await expect(page.getByText(/up to date/)).toBeVisible();
});
