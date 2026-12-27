import { expect, type Page, test } from "@playwright/test";
import { ready } from "../support/conversation";
import { press } from "../support/desktop";
import { command, stored } from "../support/features";

async function request(page: Page) {
  await ready(page, {}, { micAccess: "prompt" }, { device: "usb" });
  await page.evaluate(() => sessionStorage.setItem("holdPermission", "yes"));
  await press(page, "Start");
  await expect.poll(() => stored(page, "micPrompt")).toBe("yes");
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

async function grant(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new Event("answer-permission")));
  await expect.poll(() => stored(page, "granted")).toBe("yes");
}

async function noCall(page: Page) {
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "conversationStarts")).toBeNull();
  expect(await stored(page, "sceneShared")).toBeNull();
}

function blur(page: Page) {
  return page.evaluate(() => {
    Object.defineProperty(document, "hasFocus", { value: () => false, configurable: true });
    window.dispatchEvent(new Event("blur"));
  });
}

function focus(page: Page) {
  return page.evaluate(() => {
    Reflect.deleteProperty(document, "hasFocus");
    window.dispatchEvent(new Event("focus"));
  });
}

for (const first of ["focus", "permission"]) {
  test(`microphone permission resumes the same call when ${first} returns first`, async ({
    page,
  }) => {
    await request(page);
    await blur(page);
    if (first === "focus") await focus(page);
    else await grant(page);
    await page.clock.runFor(300);
    await noCall(page);
    if (first === "focus") await grant(page);
    else await focus(page);
    await expect(page.getByRole("meter")).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Microphone" })).toHaveValue("usb");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await stored(page, "conversationStarts")).toBe("1");
    expect(await stored(page, "micStarts")).toBe("1");
  });
}

for (const check of ["microphone_access", "microphones"]) {
  test(`returning to a granted call waits for the latest ${check} result`, async ({ page }) => {
    await request(page);
    await blur(page);
    await grant(page);
    await expect(page.getByRole("status")).toHaveText("Connecting…");
    await page.evaluate((check) => {
      const desktop = Reflect.get(window, "__TAURI_INTERNALS__");
      const invoke = desktop.invoke.bind(desktop);
      desktop.invoke = async (cmd: string, args: Record<string, unknown>) => {
        if (cmd !== check || sessionStorage.getItem("refreshing")) return invoke(cmd, args);
        sessionStorage.setItem("refreshing", "yes");
        await new Promise<void>((resolve) =>
          window.addEventListener("finish-refresh", () => resolve(), { once: true }),
        );
        return check === "microphone_access" ? "denied" : [];
      };
    }, check);
    await focus(page);
    await expect.poll(() => stored(page, "refreshing")).toBe("yes");
    await page.clock.runFor(300);
    await noCall(page);
    await page.evaluate(() => window.dispatchEvent(new Event("finish-refresh")));
    if (check === "microphone_access") {
      await expect(page.getByRole("button", { name: "Open System Settings" })).toBeVisible();
    } else {
      await expect(page.getByRole("alert")).toContainText("No microphone found");
      await press(page, "Check again");
      await expect(page.getByRole("button", { name: "Start" })).toBeEnabled();
    }
    await noCall(page);
  });
}

test("a late microphone denial waits for the quit dialog to close", async ({ page }) => {
  await request(page);
  await command(page, "quit");
  const quit = page.getByRole("dialog", { name: "Quit Lisani?" });
  await expect(quit).toBeVisible();
  await page.evaluate(() => {
    sessionStorage.setItem("refusePermission", "yes");
    window.dispatchEvent(new Event("answer-permission"));
  });
  await expect.poll(() => stored(page, "micDenied")).toBe("yes");
  await expect(quit.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(quit).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open System Settings" })).toBeVisible();
  await noCall(page);
});

test("a cancelled permission request cannot start a call when access arrives late", async ({
  page,
}) => {
  await request(page);
  await press(page, "Cancel");
  await expect(page.getByRole("radio", { checked: true })).toBeFocused();
  await grant(page);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.clock.runFor(500);
  await noCall(page);
  await expect(page.getByRole("button", { name: "Start" })).toBeEnabled();
});

test("granting permission never flashes a device confirmation while inputs load", async ({
  page,
}) => {
  await request(page);
  await page.evaluate(() => {
    const desktop = Reflect.get(window, "__TAURI_INTERNALS__");
    const invoke = desktop.invoke.bind(desktop);
    desktop.invoke = async (cmd: string, args: Record<string, unknown>) => {
      if (cmd === "microphones" && !sessionStorage.getItem("listingInputs")) {
        sessionStorage.setItem("listingInputs", "yes");
        await new Promise<void>((resolve) =>
          window.addEventListener("listed", () => resolve(), { once: true }),
        );
      }
      return invoke(cmd, args);
    };
  });
  await grant(page);
  await expect.poll(() => stored(page, "listingInputs")).toBe("yes");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await noCall(page);
  await page.evaluate(() => window.dispatchEvent(new Event("listed")));
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("1");
});

test("a denied microphone leaves the call closed until the user restores access", async ({
  page,
}) => {
  await request(page);
  await page.evaluate(() => {
    sessionStorage.setItem("refusePermission", "yes");
    window.dispatchEvent(new Event("answer-permission"));
  });
  await press(page, "Open System Settings");
  await noCall(page);
  await page.evaluate(() => {
    sessionStorage.setItem("granted", "yes");
    window.dispatchEvent(new Event("focus"));
  });
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("1");
});

test("a permission grant after going offline cannot start a call on reconnect", async ({
  page,
  context,
}) => {
  await request(page);
  await context.setOffline(true);
  const start = page.getByRole("button", { name: "Start" });
  await expect(start).toBeDisabled();
  await grant(page);
  await context.setOffline(false);
  await expect(start).toBeEnabled();
  await noCall(page);
  await start.click();
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "conversationStarts")).toBe("1");
});
