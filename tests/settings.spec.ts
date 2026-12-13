import AxeBuilder from "@axe-core/playwright";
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

test("About stays disabled until the microphone and its sample have been released", async ({
  page,
}) => {
  await openDesktop(page, { updates: "available" });
  await press(page, "Settings");
  const about = page.getByRole("button", { name: "About Lisani" });
  await press(page, "Test microphone");
  await expect(page.getByRole("meter", { name: "Microphone level" })).toBeVisible();
  await expect(about).toBeDisabled();
  await press(page, "Stop test");
  await press(page, "Play answer");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await expect(about).toBeDisabled();
  await press(page, "Close sample");
  await expect(about).toBeEnabled();
});

test("sending is off by default and accepting a different transcript is a separate choice", async ({
  page,
}) => {
  await openDesktop(page);
  await press(page, "Settings");
  await press(page, "Coaching");
  const provider = page.getByRole("switch", { name: "Use OpenAI" });
  await expect(provider).not.toBeChecked();
  await provider.click();
  await press(page, "Use key until I quit");
  await press(page, "Today");
  await press(page, "Start practice");
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await press(page, "Ask a follow-up");
  await press(page, "Compare with OpenAI");
  await expect(page.getByText(/0.0045/)).toBeVisible();
  await press(page, "Cancel");
  await expect(page.getByRole("heading", { name: /checkout before deciding/ })).toBeVisible();
  await press(page, "Compare with OpenAI");
  await press(page, "Send this recording");
  await expect(page.getByText("We need to run the tests first.", { exact: true })).toBeVisible();
  await press(page, "Use this transcript");
  await expect(page.getByRole("heading", { name: /test covers/ })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("sends"))).toBe("1");
  expect(await page.evaluate(() => sessionStorage.getItem("via"))).toBe("key");
});

test("partner tone and difficulty survive a restart and a switch to a prepared question", async ({
  page,
}) => {
  await openDesktop(page);
  await press(page, "Settings");
  await press(page, "Voice");
  await page.getByRole("switch", { name: "Friendlier follow-ups" }).check();
  await page.getByRole("switch", { name: "Ask a harder follow-up" }).check();
  await page.reload();
  await press(page, "Start practice");
  await press(page, "Continue without recording");
  await page.getByRole("textbox").fill("People still can’t check out.");
  await press(page, "Continue");
  await press(page, "Ask a follow-up");
  await expect(
    page.getByRole("heading", { name: /talk through a plan for checkout/i }),
  ).toBeVisible();
  await press(page, "Use a prepared question");
  await expect(page.getByRole("heading", { name: /client is counting on us/i })).toBeVisible();
  await press(page, "Use my answer");
  await expect(
    page.getByRole("heading", { name: /talk through a plan for checkout/i }),
  ).toBeVisible();
});

test("settings sections fit the smallest window and work from the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page, { model: "missing" });
  await press(page, "Settings");
  await page.getByRole("switch", { name: "Larger text" }).check();
  const tabs = page.getByRole("group", { name: "Settings sections" });
  await expect(tabs.getByRole("button", { pressed: true })).toHaveText("General");
  await expect(page.getByRole("button", { name: "Download English" })).toBeInViewport({ ratio: 1 });
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    for (const name of ["Voice", "Dictation settings", "Coaching", "General"]) {
      const tab = tabs.getByRole("button", { name, exact: true });
      await tab.press("Enter");
      await expect(tab).toBeFocused();
      await expect(tab).toHaveAttribute("aria-pressed", "true");
      await expect(tabs.getByRole("button", { pressed: true })).toHaveCount(1);
      await expect(page.getByRole("region", { name, exact: true })).toBeInViewport({ ratio: 1 });
      const { violations } = await new AxeBuilder({ page })
        .include(".settings")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect
        .soft(
          violations.flatMap((v) => v.nodes.map((n) => [v.id, n.target, n.failureSummary])),
          name,
        )
        .toEqual([]);
      expect(
        await page.getByRole("main").evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      ).toBe(true);
    }
    await page.locator("html").evaluate((root) => root.setAttribute("dir", "rtl"));
  }
});

test("a late shortcut response keeps the theme selected while registration was pending", async ({
  page,
}) => {
  await openDesktop(page);
  await press(page, "Settings");
  await press(page, "Dictation settings");
  await page.evaluate(() => sessionStorage.setItem("delayShortcut", "1"));
  const master = page.getByRole("switch", { name: "Enable dictation" });
  await master.click();
  await expect(master).toBeDisabled();
  await press(page, "General");
  await press(page, "Dark");
  await page.evaluate(() => window.dispatchEvent(new Event("allow-shortcut")));
  await press(page, "Dictation settings");
  await expect(page.getByLabel("Shortcut behavior")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("an unsupported global shortcut never claims to be active", async ({ page }) => {
  await openDesktop(page, { mac: false, noShortcut: true });
  await page.evaluate(() =>
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ shortcut: "letter" })),
  );
  await page.reload();
  await press(page, "Settings");
  await press(page, "Dictation settings");
  await expect(page.getByText(/Global shortcuts aren’t available/)).toBeVisible();
  await expect(page.getByLabel("Shortcut behavior")).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Enable dictation" })).toBeChecked();
  await expect(page.getByRole("button", { name: "Try dictation" })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Dictation settings", pressed: true }),
  ).toBeVisible();
});
