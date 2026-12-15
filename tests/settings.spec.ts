import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { command } from "./features";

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

test("About Lisani shows only the installed version on a local build", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  await press(page, "Settings");
  await page.getByRole("switch", { name: "Larger text" }).check();
  await expect(page.getByRole("button", { name: "Privacy" })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Offer to save a summary" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Updates" })).toHaveCount(0);
  const about = page.getByRole("button", { name: "About Lisani" });
  await expect(about).toBeInViewport({ ratio: 1 });
  await about.press("Enter");
  const dialog = page.getByRole("dialog", { name: "About Lisani" });
  await expect(dialog.getByRole("heading")).toHaveCount(1);
  await expect(dialog.getByText("0.1.0", { exact: true })).toBeVisible();
  await expect(dialog).not.toContainText(/local build|install a newer build/i);
  await expect(dialog.getByRole("button")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(about).toBeFocused();
  await expect(page.getByRole("button", { name: "General", pressed: true })).toBeVisible();
});

test("the application menu opens the same About dialog with a hidden sidebar", async ({ page }) => {
  await openDesktop(page, { mac: true });
  await command(page, "sidebar");
  await command(page, "about");
  const dialog = page.getByRole("dialog", { name: "About Lisani" });
  await expect(dialog.getByText("0.1.0", { exact: true })).toBeVisible();
  await command(page, "about");
  await expect(dialog).toHaveCount(1);
  await press(page, "Close");
  await expect(page.getByRole("navigation")).toHaveCount(0);
});

test("review notes, decline an update and retry after verification fails", async ({ page }) => {
  await openDesktop(page, { updates: "available" });
  await watchUpdates(page, "install_update");
  await press(page, "Settings");
  await press(page, "About Lisani");
  await expect(page.getByRole("button", { name: "Check for updates" })).toBeEnabled();
  expect(await page.evaluate(() => sessionStorage.getItem("check_update"))).toBeNull();
  await press(page, "Check for updates");
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(page.getByText("Fixes microphone selection.")).toBeVisible();
  await press(page, "Later");
  await expect(page.getByText("Fixes microphone selection.")).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("install_update"))).toBeNull();
  await press(page, "Check for updates");
  await press(page, "Install and restart");
  await expect(page.getByRole("progressbar", { name: "Installing update" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Close" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("installing"))).toBe("0.1.1");
  expect(await page.evaluate(() => sessionStorage.getItem("install_update"))).toBe("1");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-update")));
  await expect(page.getByRole("alert")).toContainText("verify the update");
  await expect(page.getByRole("button", { name: "Close" })).toBeEnabled();
  await press(page, "Check for updates");
  await expect(page.getByText("Fixes microphone selection.")).toBeVisible();
});

test("reopening About cannot start two concurrent checks", async ({ page }) => {
  await openDesktop(page, { updates: "current" });
  await watchUpdates(page, "check_update");
  await press(page, "Settings");
  await press(page, "About Lisani");
  await expect(page.getByText(/up to date/)).toHaveCount(0);
  await press(page, "Check for updates");
  await expect(page.getByRole("button", { name: "Checking…" })).toBeDisabled();
  await press(page, "Close");
  await press(page, "About Lisani");
  await press(page, "Check for updates");
  await expect(page.getByRole("button", { name: "Checking…" })).toBeDisabled();
  expect(await page.evaluate(() => sessionStorage.getItem("check_update"))).toBe("1");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-update")));
  await expect(page.getByText(/up to date/)).toBeVisible();
});
