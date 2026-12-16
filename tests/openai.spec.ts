import { expect, test } from "@playwright/test";
import { review } from "./conversation";
import { openDesktop, press } from "./desktop";

test("coaching is optional and tells speakers when English is off", async ({ page }) => {
  await openDesktop(page);
  await press(page, "Settings");
  const language = page.getByRole("switch", { name: "English transcripts" });
  await language.uncheck();
  await press(page, "Coaching");
  const offer = page.getByRole("switch", { name: "Use OpenAI" });
  await expect(offer).not.toBeChecked();
  await expect(offer).toHaveAccessibleDescription(/Enable English transcripts/);
  await press(page, "General");
  await language.check();
  await press(page, "Coaching");
  await expect(offer).not.toHaveAccessibleDescription(/Enable English transcripts/);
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
  await review(page, { mac: false }, true);
  await press(page, "Ask OpenAI…");
  await expect(page.getByRole("dialog")).toContainText("checkout is broken");
  await expect(page.getByRole("dialog")).toContainText("Does Tuesday work for you?");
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
