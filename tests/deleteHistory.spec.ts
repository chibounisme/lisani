import { expect, type Page, test } from "@playwright/test";
import { review } from "./conversation";
import { openDesktop, press } from "./desktop";
import { enlargeText } from "./features";

async function history(page: Page) {
  return page.evaluate(() => Reflect.get(window, "__TAURI_INTERNALS__").invoke("history", {}));
}

test("an unreadable entry can be deleted without affecting the rest of history", async ({
  page,
}) => {
  await review(page, { damagedEntry: true });
  await press(page, "Answers");
  await press(page, "Finish");
  await press(page, "Save");
  await press(page, "Progress");
  await page.getByRole("button", { name: /Unreadable summary/ }).click();
  await press(page, "Delete");
  await press(page, "Delete practice");
  await expect(page.getByRole("button", { name: /Saved practice/ })).toBeFocused();
  await expect(page.getByRole("button", { name: /Unreadable/ })).toHaveCount(0);
});

test("Escape cancels deletion first, then returns to the same scrolled practice", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  await enlargeText(page);
  await page.evaluate(async () => {
    document.documentElement.dir = "rtl";
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    for (let i = 0; i < 15; i++) {
      await bridge.invoke("save_session", { request: { summary: { exercise: "free" } } });
    }
  });
  await press(page, "Progress");
  const rows = page.getByRole("button", { name: /Voice recording/ });
  const scroll = () => page.getByRole("main").evaluate((el) => el.scrollTop);
  await rows.last().scrollIntoViewIfNeeded();
  const offset = await scroll();
  expect(offset).toBeGreaterThan(0);
  await rows.last().press("Enter");
  await expect(page.getByRole("heading", { name: "Saved practice" })).toBeFocused();
  expect(await scroll()).toBe(0);
  const entry = page.getByRole("region", { name: "Voice recording" });
  const back = page.getByRole("button", { name: "Back to Progress" });
  const remove = page.getByRole("button", { name: "Delete", exact: true });
  const bottom = await entry.evaluate((el) => el.getBoundingClientRect().bottom);
  expect((await back.boundingBox())?.y).toBeGreaterThanOrEqual(bottom);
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

test("a delayed clear cannot leave stale practices after returning to Progress", async ({
  page,
}) => {
  await openDesktop(page, { damagedEntry: true });
  await page.evaluate(() => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = bridge.invoke.bind(bridge);
    bridge.invoke = async (command: string, args: unknown) => {
      if (command === "delete_history") {
        await new Promise<void>((resolve) =>
          window.addEventListener("finish-clear", () => resolve(), { once: true }),
        );
      }
      return invoke(command, args);
    };
  });
  await press(page, "Progress");
  await press(page, "Clear history");
  await press(page, "Delete all practices");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Delete all practices" })).toBeDisabled();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-clear")));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await press(page, "Practice");
  await press(page, "Progress");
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
  await press(page, "Progress");
  await page.getByRole("button", { name: /Unreadable summary/ }).click();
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
