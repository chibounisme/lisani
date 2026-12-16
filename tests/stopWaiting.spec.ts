import { expect, test } from "@playwright/test";
import { review } from "./conversation";
import { press } from "./desktop";

for (const [option, submit, evidence, expected] of [
  ["Compare with OpenAI", "Send this recording", "sends", "1"],
  ["Ask OpenAI…", "Send this text", "request_coaching", "sent"],
] as const) {
  test(`stop waiting for ${submit} without applying a late reply`, async ({ page }) => {
    await review(page, { delayed: "openai" }, true);
    await page.getByRole("button", { name: option }).focus();
    await page.keyboard.press("Enter");
    await press(page, submit);
    const sent = () => page.evaluate((key) => sessionStorage.getItem(key), evidence);
    await expect.poll(sent).toBe(expected);
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(/may still charge/);
    if (submit === "Send this text") await page.keyboard.press("Escape");
    else await press(page, "Stop waiting");
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("button", { name: option })).toBeDisabled();
    await expect(page.getByRole("button", { name: option })).toBeFocused({ timeout: 1500 });
    await expect(page.getByRole("button", { name: "Finish" })).toBeEnabled();
    await page.evaluate(() => window.dispatchEvent(new Event("reply-openai")));
    await expect(page.getByRole("button", { name: option })).toBeEnabled();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText("Try this next")).toHaveCount(0);
    await expect(page.getByText(/checkout is broken/)).toBeVisible();
    expect(await sent()).toBe(expected);
  });
}

test("the saved key can only send a recording after a fresh confirmation", async ({ page }) => {
  await review(page, {}, true);
  await press(page, "Compare with OpenAI");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Send this answer to OpenAI?");
  await press(page, "Cancel");
  expect(await page.evaluate(() => sessionStorage.getItem("sends"))).toBeNull();
  await press(page, "Compare with OpenAI");
  await press(page, "Send this recording");
  await expect(dialog.getByRole("heading", { name: "Compare transcripts" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("via"))).toBe("key");
  await press(page, "Use this transcript");
  await expect(page.getByText("We need to run the tests first.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Play answer" })).toBeEnabled();
});

test("stopping while replay is closing prevents the upload", async ({ page }) => {
  await review(page, { delayed: "send" }, true);
  await press(page, "Compare with OpenAI");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Play answer" }).click();
  await expect(dialog.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await press(page, "Send this recording");
  await press(page, "Stop waiting");
  await page.evaluate(() => window.dispatchEvent(new Event("finish-stop")));
  await expect(page.getByRole("button", { name: "Compare with OpenAI" })).toBeEnabled();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("sends"))).toBeNull();
});
