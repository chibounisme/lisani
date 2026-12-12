import { expect, test } from "@playwright/test";
import { openDesktop } from "./desktop";

test("the speaker can pause in silence, finish, replay, and discard", async ({ page }) => {
  await openDesktop(page);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Start practice").click();
  await button("Start speaking").click();
  await expect(page.getByText("Recording", { exact: true })).toBeVisible();
  await button("Done speaking").click();
  await button("Play answer").click();
  await expect(button("Pause playback")).toBeVisible();
  await button("Pause playback").click();
  await button("End practice").click();
  await button("Discard session").click();
  await expect(button("Start practice")).toBeVisible();
});
