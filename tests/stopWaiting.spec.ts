import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

for (const [option, submit, evidence, expected] of [
  ["Compare with OpenAI", "Send this recording", "sends", "1"],
  ["Ask OpenAI for a suggestion", "Send this text", "request_coaching", "sent"],
] as const) {
  test(`stop waiting for ${submit} without applying a late reply`, async ({ page }) => {
    await openDesktop(page, { delayed: "openai" });
    await press(page, "Settings");
    await page.getByRole("switch", { name: /Offer OpenAI/ }).check();
    if (submit === "Send this text") await press(page, "Use key until I quit");
    for (const label of [
      "Today",
      "Start practice",
      "Start speaking",
      "Done speaking",
      option,
      submit,
    ])
      await press(page, label);
    const sent = () => page.evaluate((key) => sessionStorage.getItem(key), evidence);
    await expect.poll(sent).toBe(expected);
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(/may still charge/);
    if (submit === "Send this text") await page.keyboard.press("Escape");
    else await press(page, "Stop waiting");
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("button", { name: option })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Finish" })).toBeEnabled();
    await page.evaluate(() => window.dispatchEvent(new Event("reply-openai")));
    await expect(page.getByRole("button", { name: option })).toBeEnabled();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText("One idea from your wording")).toHaveCount(0);
    await expect(page.getByText(/checkout is broken/)).toBeVisible();
    expect(await sent()).toBe(expected);
  });
}

test("stopping while replay is closing prevents the upload", async ({ page }) => {
  await openDesktop(page, { delayed: "send" });
  await press(page, "Settings");
  await page.getByRole("switch", { name: /Offer OpenAI/ }).check();
  for (const label of [
    "Today",
    "Start practice",
    "Start speaking",
    "Done speaking",
    "Compare with OpenAI",
  ])
    await press(page, label);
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
