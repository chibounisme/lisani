import { expect, test } from "@playwright/test";
import { begin, ready } from "./conversation";
import { openDesktop } from "./desktop";
import { command, stored } from "./features";

for (const name of ["macOS", "Windows and Linux"]) {
  test(`the primary File command starts a private rehearsal on ${name}`, async ({ page }) => {
    const mac = name === "macOS";
    await openDesktop(page, { mac });
    const draft = page.getByRole("textbox", { name: "What do you want to say?" });
    await draft.fill("Reschedule a library visit.");
    await command(page, "shortcuts");
    const shortcuts = page.getByRole("main");
    await expect(shortcuts.getByRole("heading", { name: "Keyboard shortcuts" })).toBeFocused();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(shortcuts.getByText("New rehearsal").locator("..")).toContainText(
      mac ? "⌘ N" : "Ctrl N",
    );
    await expect(shortcuts.getByText("Today, Progress, Usage").locator("..")).toContainText(
      mac ? "⌘ 1, 3, 4" : "Ctrl 1, 3, 4",
    );
    await expect(shortcuts.getByText("New practice")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(draft).toBeFocused();
    await expect(draft).toHaveValue("Reschedule a library visit.");
    await expect(page.getByRole("button", { name: "Usage", exact: true })).toHaveAttribute(
      "aria-keyshortcuts",
      mac ? "Meta+4" : "Control+4",
    );
    await command(page, "usage");
    await expect(page.getByRole("heading", { name: "Usage", exact: true })).toBeVisible();
    await command(page, "rehearsal");
    await expect(draft).toBeFocused();
    await page.getByRole("button", { name: "Review scene" }).press("Enter");
    await expect(page.getByRole("heading", { name: "Who are you speaking to?" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("textbox", { name: "Conversation partner" })).toBeFocused();
    await page.keyboard.type("The librarian");
    await expect(page.getByRole("button", { name: "Start conversation" })).toBeEnabled();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(draft).toBeFocused();
    await expect(draft).toHaveValue("Reschedule a library visit.");
    expect(await stored(page, "conversationStarts")).toBeNull();
  });
  test(`Recording shortcut on ${name} matches its label and ignores other modifiers`, async ({
    page,
  }) => {
    const mac = name === "macOS";
    await ready(page, {}, { mac });
    expect(await page.locator("html").evaluate((el) => el.hasAttribute("data-mac"))).toBe(mac);
    await begin(page);
    const record = page.getByRole("button", { name: "Start speaking" });
    await expect(record).toHaveAttribute(
      "title",
      mac ? "Start speaking · ⌘ Return" : "Start speaking · Ctrl Enter",
    );
    await expect(record).toHaveAttribute("aria-keyshortcuts", mac ? "Meta+Enter" : "Control+Enter");
    await page.keyboard.press(mac ? "Control+Enter" : "Meta+Enter");
    await page.keyboard.press("Control+Meta+Enter");
    await page.keyboard.press(mac ? "Meta+Shift+Enter" : "Control+Shift+Enter");
    expect(await page.evaluate(() => sessionStorage.getItem("micStarts"))).toBeNull();
    await expect(record).toBeVisible();
    await page.keyboard.press(mac ? "Meta+Enter" : "Control+Enter");
    await expect(page.getByRole("button", { name: "Send reply" })).toBeVisible();
  });
}
