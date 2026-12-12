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

test("editing an answer changes the question and removes outdated suggestions", async ({
  page,
}) => {
  await openDesktop(page);
  const press = (name: string) => page.getByRole("button", { name, exact: true }).click();
  await press("Start practice");
  await press("Start speaking");
  await press("Done speaking");
  await expect(page.getByRole("heading", { name: /checkout before deciding/ })).toBeVisible();
  await press("Misheard me");
  await page
    .getByRole("textbox", { name: "What you said" })
    .fill("We should check whether the tests pass before we release.");
  await press("Use correction");
  await expect(page.getByRole("heading", { name: /test covers/ })).toBeVisible();
  await press("Start speaking");
  await press("Done speaking");
  await expect(page.getByRole("heading", { name: "Listen back" })).toBeVisible();
  await press("See details");
  await expect(
    page.getByText("We should check whether the tests pass before we release.", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/due to the fact/)).toHaveCount(0);
  await press("Try again");
  await expect(page.getByRole("heading", { name: /two customers/ })).toBeVisible();
});
