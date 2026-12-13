import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

test("coaching stays in settings and explains when it needs English", async ({ page }) => {
  await openDesktop(page, { firstRun: true, mac: true });
  const language = page.getByLabel("Speaking language");
  const offer = page.getByRole("switch", { name: "Use OpenAI" });
  const hint = /Set Speaking language to English/;
  await language.selectOption("any");
  await expect(page.getByLabel("Conversation partner")).toHaveValue("off");
  await expect(page.getByRole("button", { name: "Add key" })).toHaveCount(0);
  await press(page, "Finish setup");
  await press(page, "Settings");
  await press(page, "Coaching");
  await expect(offer).toHaveAccessibleDescription(hint);
  await expect(offer).not.toBeChecked();
  await press(page, "General");
  await language.selectOption("en");
  await press(page, "Coaching");
  await expect(page.getByText(hint)).toHaveCount(0);
  await offer.check();
  await press(page, "Add key");
  await expect(page.getByText("Key saved")).toBeVisible();

  await press(page, "General");
  await language.selectOption("any");
  await press(page, "Coaching");
  await expect(page.getByText(hint)).toBeVisible();
  await expect(offer).toBeChecked();
  await press(page, "Manage");
  await expect(page.getByRole("button", { name: "Remove OpenAI key" })).toBeEnabled();
  await press(page, "Close");
  expect(await page.evaluate(() => sessionStorage.getItem("check_openai_model"))).toBeNull();
});

test("the Mac key prompt stays native and a lookup sends no recording", async ({ page }) => {
  await openDesktop(page, { mac: true });
  await press(page, "Settings");
  await press(page, "Coaching");
  const option = page.getByRole("switch", { name: "Use OpenAI" });
  await option.check();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await press(page, "Add key");
  await expect(page.getByText("Key saved")).toBeVisible();
  await page.getByText("Check access", { exact: true }).click();
  await page.getByLabel("Model to check").selectOption("transcribe");
  await press(page, "Check model");
  await expect(page.getByText(/Billing and permission/)).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("sends"))).toBeNull();
  await option.uncheck();
  await option.check();
  await expect(page.getByText("Key saved")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add key" })).toHaveCount(0);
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
  await press(page, "Add key");
  await expect(page.getByText("Key saved")).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).toEqual(beforeKey);
  for (const label of ["Today", "Start practice", "Start speaking", "Done speaking", "Ask OpenAI…"])
    await press(page, label);
  await expect(page.getByRole("dialog")).toContainText("checkout is broken");
  await expect(page.getByRole("dialog")).toContainText("What do you recommend?");
  await press(page, "Cancel");
  expect(await page.evaluate(() => sessionStorage.getItem("request_coaching"))).toBeNull();
  await press(page, "Ask OpenAI…");
  await press(page, "Send this text");
  await expect(page.getByText("Try this next")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("sends"))).toBeNull();
  await press(page, "Edit transcript");
  await page.getByLabel("What you said").fill("We should call the customer first.");
  await press(page, "Use correction");
  await expect(page.getByText(/checkout is broken/)).toHaveCount(0);
  await expect(page.getByText("Try this next")).toHaveCount(0);
  await press(page, "Ask OpenAI…");
  await press(page, "Send this text");
  await expect(page.getByRole("alert")).toContainText(/didn’t match/);
});
