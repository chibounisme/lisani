import { expect, test } from "@playwright/test";
import { begin, ready } from "../support/conversation";
import { openDesktop } from "../support/desktop";
import { command, stored } from "../support/features";

test("the primary File command returns to a private scenario choice on macOS", async ({ page }) => {
  // macOS WebKit uses Option-Tab to include buttons in keyboard navigation.
  const tab = "Alt+Tab";
  await openDesktop(page);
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
  await expect(shortcuts.getByText("New practice").locator("..")).toContainText("⌘ N");
  await expect(
    shortcuts.getByText("Practice, Breathing, History, Usage, Stats").locator(".."),
  ).toContainText("⌘ 1, 2, 3, 4, 5");
  await expect(shortcuts.getByText("New practice")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(scenario).toBeFocused();
  await expect(scenario).toBeChecked();
  await expect(page.getByRole("button", { name: "Usage", exact: true })).toHaveAttribute(
    "aria-keyshortcuts",
    "Meta+4",
  );
  await command(page, "usage");
  await expect(page.getByRole("heading", { name: "Usage", exact: true })).toBeVisible();
  await command(page, "rehearsal");
  await expect(scenario).toBeFocused();
  await page.keyboard.press(tab);
  await expect(page.getByRole("button", { name: "Use my own situation" })).toBeFocused();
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

test("the macOS mute shortcut ignores other modifiers and toggles once when held", async ({
  page,
}) => {
  await ready(page);
  await expect(page.locator("html")).toHaveAttribute("data-mac");
  await begin(page);
  const mic = page.locator(".record-button");
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(mic).toHaveAttribute("title", "Mute · ⌘ Return");
  await expect(mic).toHaveAttribute("aria-keyshortcuts", "Meta+Enter");
  await page.keyboard.press("Control+Enter");
  await page.keyboard.press("Control+Meta+Enter");
  await page.keyboard.press("Meta+Shift+Enter");
  await expect(mic).toHaveAccessibleName("Mute");
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "micStarts")).toBe("1");
  await page.keyboard.down("Meta");
  await page.keyboard.down("Enter");
  await expect(mic).toHaveAccessibleName("Unmute");
  await expect(mic).toHaveAttribute("title", "Unmute · ⌘ Return");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Meta");
  await page.keyboard.up("Enter");
  await expect(mic).toHaveAccessibleName("Unmute");
  await expect(page.getByRole("meter")).toHaveCount(0);
  expect(await stored(page, "micStarts")).toBe("1");
  expect(await stored(page, "conversationReplies")).toBe("1");
  await page.keyboard.press("Meta+Enter");
  await expect(mic).toHaveAccessibleName("Mute");
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "micStarts")).toBe("2");
  expect(await stored(page, "finished")).toBeNull();
});
