import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { enable, options, recording } from "./dictate";
import { command, stored } from "./features";

test("dictation is off by default and only Settings can enable it", async ({ page }) => {
  await openDesktop(page, { mac: true });
  await expect(page.getByRole("navigation").getByRole("button", { name: "Dictation" })).toHaveCount(
    0,
  );
  await command(page, "dictate");
  await expect.poll(() => stored(page, "declined")).toBe("yes");
  expect(await stored(page, "micStarts")).toBeNull();
  await options(page);
  const master = page.getByRole("switch", { name: "Enable dictation" });
  await expect(master).not.toBeChecked();
  await expect(page.getByLabel("Global shortcut")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Try dictation|Start dictation/ })).toHaveCount(0);
  await master.check();
  await expect(page.getByLabel("Global shortcut")).toHaveValue("letter");
  await expect(page.getByLabel("Write text")).toHaveValue("live");
  await page.getByLabel("Shortcut behavior").selectOption("hold");
  await master.uncheck();
  await expect.poll(() => stored(page, "shortcut")).toBe("off");
  await page.reload();
  await options(page);
  await expect(master).not.toBeChecked();
  await master.check();
  await expect(page.getByLabel("Shortcut behavior")).toHaveValue("hold");
});

test("dictation leaves the focused workspace in place and sends no words to the bar", async ({
  page,
}) => {
  await enable(page);
  await press(page, "Practice");
  await press(page, "Hide sidebar");
  const main = page.locator('[data-page="practice"]');
  await main.evaluate((el) => (el.scrollTop = el.scrollHeight));
  const offset = await main.evaluate((el) => el.scrollTop);
  await command(page, "dictate");
  await recording(page);
  await expect.poll(() => stored(page, "preview")).toBe("1");
  await expect(main).toHaveCount(1);
  await expect(page.locator(".shell")).not.toContainText("I would wait until Thursday");
  await command(page, "dictation-stop");
  await expect(page.getByRole("button", { name: "Show sidebar" })).toBeVisible();
  expect(await main.evaluate((el) => el.scrollTop)).toBe(offset);
  expect(await stored(page, "barHasWords")).toBeNull();
  expect(await stored(page, "reveal")).not.toBe("true");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("live writing survives hidden captions and avoids duplicating a changed field", async ({
  page,
}) => {
  await enable(page);
  await press(page, "Settings");
  await page.getByRole("switch", { name: "Live transcript" }).uncheck();
  await press(page, "Today");
  await command(page, "dictate");
  await recording(page);
  await expect.poll(() => stored(page, "stream")).toBe("true");
  await expect.poll(() => stored(page, "preview")).toBe("1");
  expect(await stored(page, "barHasWords")).toBeNull();
  await page.evaluate(() => sessionStorage.setItem("partial", "yes"));
  await command(page, "dictation-stop");
  await expect(page.getByRole("textbox", { name: "Dictated text" })).toHaveValue(/Thursday/);
  await expect(page.getByText(/Some words may already/)).toBeVisible();
  expect(await stored(page, "inserted")).toBeNull();
});

test("older permissions cover only final text until the speaker picks live", async ({ page }) => {
  await openDesktop(page, { mac: true });
  await page.evaluate(() =>
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ insert: true })),
  );
  await page.reload();
  await command(page, "dictate");
  await recording(page);
  expect(await stored(page, "stream")).toBe("false");
  expect(await stored(page, "preview")).toBeNull();
  await command(page, "dictation-stop");
  await options(page);
  await expect(page.getByLabel("Global shortcut")).toHaveValue("off");
  await page.getByLabel("Write text").selectOption("live");
  await expect(page.getByLabel("Write text")).toHaveValue("live");
  await page.reload();
  await command(page, "dictate");
  await expect.poll(() => stored(page, "stream")).toBe("true");
  await command(page, "dictation-cancel");
});

test("a shortcut that used to open a copy preview cannot gain insertion rights", async ({
  page,
}) => {
  await openDesktop(page, { mac: true });
  await page.evaluate(() =>
    localStorage.setItem(
      "lisani.preferences.v1",
      JSON.stringify({ shortcut: "space", insert: false }),
    ),
  );
  await page.reload();
  await options(page);
  await expect(page.getByLabel("Write text")).toHaveValue("copy");
  await command(page, "dictate");
  await recording(page);
  await command(page, "dictation-stop");
  await expect(page.getByRole("button", { name: "Copy text" })).toBeVisible();
  expect(await stored(page, "inserted")).toBeNull();
});

test("a shortcut conflict on restart leaves menu dictation available", async ({ page }) => {
  await openDesktop(page, { mac: true, conflict: true });
  await page.evaluate(() =>
    localStorage.setItem(
      "lisani.preferences.v1",
      JSON.stringify({ shortcut: "space", insert: true, liveInsertion: true }),
    ),
  );
  await page.reload();
  await options(page);
  await expect(page.getByText(/couldn’t be registered/)).toBeVisible();
  await expect(page.getByLabel("Global shortcut")).toHaveValue("off");
  await command(page, "dictate");
  await recording(page);
  await expect.poll(() => stored(page, "stream")).toBe("true");
  await command(page, "dictation-cancel");
  await page.getByLabel("Write text").selectOption("final");
  await expect(page.getByLabel("Write text")).toHaveValue("final");
  await page.getByLabel("Global shortcut").selectOption("letter");
  await expect(page.getByLabel("Global shortcut")).toHaveValue("letter");
});

test("unavailable floating controls prevent the microphone opening", async ({ page }) => {
  await enable(page);
  await page.evaluate(() => sessionStorage.setItem("barFailed", "1"));
  await command(page, "dictate");
  await expect(page.getByRole("alert")).toContainText("dictation bar");
  expect(await stored(page, "micStarts")).toBeNull();
  expect(await stored(page, "studio")).toBe("idle");
  await press(page, "Close");
});

test("a clipped take explains the signal and any words left in a field", async ({ page }) => {
  await enable(page);
  await command(page, "dictate");
  await recording(page);
  await page.evaluate(() => {
    sessionStorage.setItem("clipped", "1");
    sessionStorage.setItem("partial", "yes");
  });
  await command(page, "dictation-stop");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("microphone limit");
  await expect(dialog).toContainText("original field");
  await expect(dialog).not.toContainText("copy");
  await expect(dialog.getByRole("textbox")).toHaveCount(0);
  await press(page, "Close");
});

for (const review of [false, true]) {
  test(`a failed final transcript keeps the draft warning with review ${review ? "on" : "off"}`, async ({
    page,
  }) => {
    await enable(page, { mac: true, transcript: "unavailable" }, review);
    await command(page, "dictate");
    await recording(page);
    await expect.poll(() => stored(page, "preview")).toBe("1");
    await page.evaluate(() => sessionStorage.setItem("partial", "yes"));
    await command(page, "dictation-stop");
    const result = page.getByRole("dialog", { name: "Dictated text" });
    await expect(result).toContainText("couldn’t transcribe");
    await expect(result).toContainText("original field");
    await expect(result.getByRole("button", { name: "Play answer" })).toHaveCount(review ? 1 : 0);
    await expect(result.getByRole("button", { name: "Copy text" })).toHaveCount(0);
    expect(await stored(page, "inserted")).toBeNull();
    expect(await stored(page, "reviewId")).toBeNull();
    await press(page, "Close");
    await expect.poll(() => stored(page, "studio")).toBe("idle");
  });
}

test("an interrupted take without review never promises playback", async ({ page }) => {
  await enable(page, { mac: true, interrupted: true });
  await command(page, "dictate");
  const result = page.getByRole("dialog", { name: "Dictated text" });
  await expect(result).toContainText("interrupted");
  await expect(result).not.toContainText("listen back");
  await expect(result.getByRole("button", { name: "Play answer" })).toHaveCount(0);
  await press(page, "Close");
  await expect.poll(() => stored(page, "studio")).toBe("idle");
});

test("a Mac can write only when stopped, with no preview work", async ({ page }) => {
  await enable(page);
  await options(page);
  await page.getByLabel("Write text").selectOption("final");
  await press(page, "Today");
  await command(page, "dictate");
  await recording(page);
  await command(page, "dictation-stop");
  await expect.poll(() => stored(page, "inserted")).toBe("once");
  expect(await stored(page, "stream")).toBe("false");
  expect(await stored(page, "preview")).toBeNull();
});

test("macOS access is requested only by the explicit button", async ({ page }) => {
  await openDesktop(page, { mac: true });
  await page.evaluate(() => sessionStorage.setItem("blockAccess", "1"));
  await options(page);
  await page.getByRole("switch", { name: "Enable dictation" }).check();
  await expect(page.getByText(/Privacy & Security → Accessibility/)).toBeVisible();
  expect(await stored(page, "requestedAccess")).toBeNull();
  await press(page, "Request access");
  expect(await stored(page, "requestedAccess")).toBe("yes");
  await page.evaluate(() => {
    sessionStorage.removeItem("blockAccess");
    window.dispatchEvent(new Event("focus"));
  });
  await expect(page.getByRole("button", { name: "Request access" })).toHaveCount(0);
});
