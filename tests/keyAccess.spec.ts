import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

test("a saved key reconnects without a model request and switching off cancels reconnect", async ({
  page,
}) => {
  await openDesktop(page, { mac: true });
  await press(page, "Settings");
  await press(page, "Coaching");
  const use = page.getByRole("switch", { name: "Use OpenAI" });
  await use.check();
  await press(page, "Save in Keychain");
  await expect(page.getByText(/Saved in Keychain/)).toBeVisible();
  await page.reload();
  await press(page, "Settings");
  await press(page, "Coaching");
  await expect(page.getByText(/Saved in Keychain/)).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("restores"))).toBe("1");
  expect(await page.evaluate(() => sessionStorage.getItem("check_openai_model"))).toBeNull();
  await use.uncheck();
  await page.reload();
  await press(page, "Settings");
  await press(page, "Coaching");
  await expect(use).not.toBeChecked();
  expect(await page.evaluate(() => sessionStorage.getItem("restores"))).toBe("1");
});

test("deleting a saved key requires confirmation and ends automatic reconnect", async ({
  page,
}) => {
  await openDesktop(page, { mac: true });
  await press(page, "Settings");
  await press(page, "Coaching");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Save in Keychain");
  await press(page, "Remove saved key");
  await press(page, "Cancel");
  await expect(page.getByText(/Saved in Keychain/)).toBeVisible();
  await press(page, "Remove saved key");
  await press(page, "Remove key");
  await expect(page.getByRole("button", { name: "Save in Keychain" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("deletedKey"))).toBe("yes");
  await page.reload();
  await press(page, "Settings");
  await press(page, "Coaching");
  expect(await page.evaluate(() => sessionStorage.getItem("restores"))).toBeNull();
});

test("a locked vault offers a session key and never switches to a different key silently", async ({
  page,
}) => {
  await openDesktop(page, { mac: false });
  await expect(page.getByRole("button", { name: "Settings", exact: true })).toBeVisible();
  await page.evaluate(() => {
    localStorage.setItem(
      "lisani.preferences.v1",
      JSON.stringify({ provider: true, rememberKey: true }),
    );
    sessionStorage.setItem("locked", "yes");
  });
  await page.reload();
  await press(page, "Settings");
  await press(page, "Coaching");
  await expect(page.getByRole("alert")).toContainText("locked");
  await press(page, "Use key until I quit");
  await expect(page.getByText(/Key in memory/)).toBeVisible();
  await page.reload();
  await press(page, "Settings");
  await press(page, "Coaching");
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("restores"))).toBe("1");
});
