import { expect, type Page, test } from "@playwright/test";
import { ready } from "../support/conversation";
import { press } from "../support/desktop";
import { stored } from "../support/features";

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

for (const first of ["focus", "permission"]) {
  test(`microphone permission resumes the same call when ${first} returns first`, async ({
    page,
  }) => {
    await request(page);
    await page.evaluate(() => {
      Object.defineProperty(document, "hasFocus", { value: () => false, configurable: true });
      window.dispatchEvent(new Event("blur"));
    });
    const focus = () =>
      page.evaluate(() => {
        Reflect.deleteProperty(document, "hasFocus");
        window.dispatchEvent(new Event("focus"));
      });
    if (first === "focus") await focus();
    else await grant(page);
    await page.clock.runFor(300);
    await noCall(page);
    if (first === "focus") await grant(page);
    else await focus();
    await expect(page.getByRole("meter")).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Microphone" })).toHaveValue("usb");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await stored(page, "conversationStarts")).toBe("1");
    expect(await stored(page, "micStarts")).toBe("1");
  });
}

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
