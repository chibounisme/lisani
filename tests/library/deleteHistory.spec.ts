import { expect, type Page, test } from "@playwright/test";
import { openDesktop, press } from "../support/desktop";
import { enlargeText } from "../support/features";

async function history(page: Page) {
  return page.evaluate(() => Reflect.get(window, "__TAURI_INTERNALS__").invoke("history", {}));
}

test("an unreadable entry can be deleted without affecting the rest of history", async ({
  page,
}) => {
  await openDesktop(page, {
    damagedEntry: true,
    legacy: [{ summary: { exercise: "conversation-personal" } }],
  });
  await press(page, "History");
  await page.getByRole("button", { name: /^Unreadable summary/ }).click();
  await press(page, "Delete");
  await press(page, "Delete practice");
  await expect(page.getByRole("button", { name: /^Saved practice/ })).toBeFocused();
  await expect(page.getByRole("button", { name: /Unreadable/ })).toHaveCount(0);
});

test("Escape cancels deletion first, then returns to the same scrolled practice", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page, {
    legacy: Array.from({ length: 15 }, (_, i) => ({
      createdMs: Date.now() - i * 1000,
      summary: { exercise: "free" },
    })),
  });
  await enlargeText(page);
  await page.evaluate(() => {
    document.documentElement.dir = "rtl";
  });
  await press(page, "History");
  const rows = page.getByRole("button", { name: /^Voice recording/ });
  const scroll = () => page.locator(".library:visible").evaluate((el) => el.scrollTop);
  await rows.last().scrollIntoViewIfNeeded();
  const offset = await scroll();
  expect(offset).toBeGreaterThan(0);
  await rows.last().press("Enter");
  await expect(page.getByRole("heading", { name: "Voice recording" })).toBeFocused();
  expect(await scroll()).toBe(0);
  const entry = page.getByRole("region", { name: "Voice recording" });
  const back = page.getByRole("button", { name: "Back to history" });
  const remove = page.getByRole("button", { name: "Delete", exact: true });
  await expect(entry).toBeVisible();
  await expect(back).toBeInViewport({ ratio: 1 });
  await expect(remove).toBeInViewport({ ratio: 1 });
  await press(page, "Delete");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Delete" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(rows.last()).toBeFocused();
  expect(await scroll()).toBe(offset);
  await press(page, "Clear history");
  await expect(rows).toHaveCount(15);
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Clear history" })).toBeFocused();
  expect(await history(page)).toHaveLength(15);
});

test("a delayed clear cannot leave stale practices after returning to History", async ({
  page,
}) => {
  await openDesktop(page, { damagedEntry: true });
  await page.evaluate(() => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = bridge.invoke.bind(bridge);
    bridge.invoke = async (command: string, args: unknown) => {
      if (command === "archive_clear") {
        await new Promise<void>((resolve) =>
          window.addEventListener("finish-clear", () => resolve(), { once: true }),
        );
      }
      return invoke(command, args);
    };
  });
  await press(page, "History");
  await press(page, "Clear history");
  await press(page, "Delete all practices");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Delete all practices" })).toBeDisabled();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-clear")));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await press(page, "Practice");
  await press(page, "History");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
  expect(await history(page)).toHaveLength(0);
});

test("a failed deletion keeps the saved practice and lets Escape cancel the retry", async ({
  page,
}) => {
  await openDesktop(page, { damagedEntry: true });
  await page.evaluate(() => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = bridge.invoke.bind(bridge);
    bridge.invoke = async (command: string, args: unknown) => {
      if (command === "delete_session") throw "Couldn’t delete this practice.";
      return invoke(command, args);
    };
  });
  await press(page, "History");
  await page.getByRole("button", { name: /^Unreadable summary/ }).click();
  await press(page, "Delete");
  await press(page, "Delete practice");
  const confirmation = page.getByRole("dialog", { name: "Delete this practice?" });
  await expect(confirmation.getByRole("alert")).toContainText("Couldn’t delete");
  await expect(confirmation.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(confirmation).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete" })).toBeFocused();
  expect(await history(page)).toHaveLength(1);
});
