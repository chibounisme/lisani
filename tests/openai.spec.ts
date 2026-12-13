import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

test("setup and settings explain when OpenAI practice needs English", async ({ page }) => {
  await openDesktop(page, { firstRun: true, mac: true });
  const language = page.getByLabel("Speaking language");
  const offer = page.getByRole("switch", { name: "Use OpenAI" });
  const hint = /Set Speaking language to English/;
  await language.selectOption("any");
  await page.getByText("OpenAI coaching", { exact: true }).click();
  await expect(page.getByText(hint)).toBeVisible();
  await expect(offer).toHaveAccessibleDescription(hint);
  await expect(offer).not.toBeChecked();
  await press(page, "Skip setup");
  await press(page, "Settings");
  await press(page, "Coaching");
  await expect(offer).toHaveAccessibleDescription(hint);
  await press(page, "General");
  await language.selectOption("en");
  await press(page, "Coaching");
  await expect(page.getByText(hint)).toHaveCount(0);
  await offer.check();
  await press(page, "Use key until I quit");
  await expect(page.getByText(/Key in memory/)).toBeVisible();

  await press(page, "General");
  await language.selectOption("any");
  await press(page, "Coaching");
  await expect(page.getByText(hint)).toBeVisible();
  await expect(offer).toBeChecked();
  await press(page, "Forget key");
  const remove = page.getByRole("button", { name: "Remove saved key" });
  await expect(remove).toHaveCount(0);
  await page.getByText("Saved key", { exact: true }).click();
  await expect(remove).toBeEnabled();
  await expect(page.getByRole("button", { name: "Use key until I quit" })).toBeEnabled();
  expect(await page.evaluate(() => sessionStorage.getItem("check_openai_model"))).toBeNull();
});

test("the Mac key prompt stays native and a lookup sends no recording", async ({ page }) => {
  await openDesktop(page, { mac: true });
  await press(page, "Settings");
  await press(page, "Coaching");
  const option = page.getByRole("switch", { name: "Use OpenAI" });
  await option.check();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await press(page, "Save in Keychain");
  await expect(page.getByText(/Saved in Keychain/)).toBeVisible();
  await page.getByText("Check access", { exact: true }).click();
  await page.getByLabel("Model to check").selectOption("transcribe");
  await press(page, "Check model");
  await expect(page.getByText(/Billing and permission/)).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("sends"))).toBeNull();
  await press(page, "Stop using key");
  await page.getByText("Saved key", { exact: true }).click();
  await press(page, "Use saved key");
  await expect(page.getByText(/Saved in Keychain/)).toBeVisible();
  await option.uncheck();
  await option.check();
  await page.getByText("Saved key", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Use saved key" })).toBeVisible();
});

test("a suggestion requires a separate preview and expires with the quoted words", async ({
  page,
}) => {
  await openDesktop(page, { mac: false });
  await press(page, "Settings");
  await press(page, "Coaching");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await expect(page.locator("input[type=password]")).toHaveCount(0);
  const beforeKey = await page.evaluate(() => JSON.stringify(localStorage));
  await press(page, "Use key until I quit");
  await expect(page.getByText(/Key in memory/)).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).toEqual(beforeKey);
  for (const label of [
    "Today",
    "Start practice",
    "Start speaking",
    "Done speaking",
    "Ask OpenAI for a suggestion",
  ])
    await press(page, label);
  await expect(page.getByRole("dialog")).toContainText("checkout is broken");
  await expect(page.getByRole("dialog")).toContainText("What do you recommend?");
  await press(page, "Cancel");
  expect(await page.evaluate(() => sessionStorage.getItem("request_coaching"))).toBeNull();
  await press(page, "Ask OpenAI for a suggestion");
  await press(page, "Send this text");
  await expect(page.getByText("One idea from your wording")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("sends"))).toBeNull();
  await press(page, "Misheard me");
  await page.getByLabel("What you said").fill("We should call the customer first.");
  await press(page, "Use correction");
  await expect(page.getByText(/checkout is broken/)).toHaveCount(0);
  await expect(page.getByText("One idea from your wording")).toHaveCount(0);
  await press(page, "Ask OpenAI for a suggestion");
  await press(page, "Send this text");
  await expect(page.getByRole("alert")).toContainText(/didn’t match/);
});
test("a failed forget keeps the active key controls available for retry", async ({ page }) => {
  await openDesktop(page, { mac: true });
  await press(page, "Settings");
  const offer = page.getByRole("switch", { name: /Offer OpenAI/ });
  await offer.check();
  await press(page, "Use key until I quit");
  await expect(page.getByRole("button", { name: "Forget key" })).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("refuseForget", "yes"));
  await offer.click();
  await expect(page.getByRole("alert")).toContainText(/still in memory/);
  await expect(offer).toBeChecked();
  await expect(page.getByRole("button", { name: "Forget key" })).toBeVisible();
  await page.evaluate(() => sessionStorage.removeItem("refuseForget"));
  await offer.uncheck();
  await expect(page.getByRole("button", { name: "Forget key" })).toHaveCount(0);
});
