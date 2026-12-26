import { expect, test } from "@playwright/test";
import { begin, ready } from "./conversation";
import { openDesktop } from "./desktop";
import { command, stored } from "./features";

for (const name of ["macOS", "Windows and Linux"]) {
  test(`the primary File command returns to a private scenario choice on ${name}`, async ({
    page,
    browserName,
  }) => {
    const mac = name === "macOS";
    // macOS WebKit uses Option-Tab to include buttons in keyboard navigation.
    const tab = browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
    await openDesktop(page, { mac });
    const scenario = page.getByRole("radio", { name: "Reschedule an appointment" });
    await scenario.check();
    await scenario.focus();
    await command(page, "shortcuts");
    const shortcuts = page.getByRole("main");
    await expect(shortcuts.getByRole("heading", { name: "Help" })).toBeFocused();
    await expect(
      shortcuts.getByRole("button", { name: "Keyboard shortcuts", pressed: true }),
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(shortcuts.getByText("New practice").locator("..")).toContainText(
      mac ? "⌘ N" : "Ctrl N",
    );
    await expect(shortcuts.getByText("Practice, Progress, Usage").locator("..")).toContainText(
      mac ? "⌘ 1, 3, 4" : "Ctrl 1, 3, 4",
    );
    await expect(shortcuts.getByText("New practice")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(scenario).toBeFocused();
    await expect(scenario).toBeChecked();
    await expect(page.getByRole("button", { name: "Usage", exact: true })).toHaveAttribute(
      "aria-keyshortcuts",
      mac ? "Meta+4" : "Control+4",
    );
    await command(page, "usage");
    await expect(page.getByRole("heading", { name: "Usage", exact: true })).toBeVisible();
    await command(page, "rehearsal");
    await expect(scenario).toBeFocused();
    await page.keyboard.press(tab);
    await expect(page.getByRole("button", { name: "Start" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Connect to OpenAI" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
    await page.keyboard.press(tab);
    await expect(page.getByRole("button", { name: "Connect", exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(scenario).toBeFocused();
    await expect(scenario).toBeChecked();
    expect(await stored(page, "conversationStarts")).toBeNull();
  });
  test(`Mute shortcut on ${name} matches its label and ignores other modifiers`, async ({
    page,
  }) => {
    const mac = name === "macOS";
    await ready(page, {}, { mac });
    expect(await page.locator("html").evaluate((el) => el.hasAttribute("data-mac"))).toBe(mac);
    await begin(page);
    const mic = page.locator(".record-button");
    await expect(page.getByRole("meter")).toBeVisible();
    await expect(mic).toHaveAttribute("title", mac ? "Mute · ⌘ Return" : "Mute · Ctrl Enter");
    await expect(mic).toHaveAttribute("aria-keyshortcuts", mac ? "Meta+Enter" : "Control+Enter");
    await page.keyboard.press(mac ? "Control+Enter" : "Meta+Enter");
    await page.keyboard.press("Control+Meta+Enter");
    await page.keyboard.press(mac ? "Meta+Shift+Enter" : "Control+Shift+Enter");
    await expect(mic).toHaveAccessibleName("Mute");
    await expect(page.getByRole("meter")).toBeVisible();
    expect(await stored(page, "micStarts")).toBe("1");
    const shortcut = mac ? "Meta+Enter" : "Control+Enter";
    await page.keyboard.press(shortcut);
    await expect(mic).toHaveAccessibleName("Unmute");
    await expect(mic).toHaveAttribute("title", mac ? "Unmute · ⌘ Return" : "Unmute · Ctrl Enter");
    await expect(page.getByRole("meter")).toHaveCount(0);
    await page.keyboard.press(shortcut);
    await expect(mic).toHaveAccessibleName("Mute");
    await expect(page.getByRole("meter")).toBeVisible();
    expect(await stored(page, "micStarts")).toBe("2");
    expect(await stored(page, "finished")).toBeNull();
  });
}
