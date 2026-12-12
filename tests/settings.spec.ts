import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";

test("a local build makes no offer to download an update", async ({ page }) => {
  await openDesktop(page);
  await press(page, "Settings");
  await expect(page.getByText(/Local build/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Check for updates" })).toHaveCount(0);
});

test("review notes, decline an update and retry after verification fails", async ({ page }) => {
  await openDesktop(page, { updates: "available" });
  await press(page, "Settings");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await press(page, "Check for updates");
  await expect(page.getByText("Fixes microphone selection.")).toBeVisible();
  await press(page, "Later");
  await press(page, "Check for updates");
  await press(page, "Install and restart");
  await expect(page.getByRole("alert")).toContainText("verify the update");
  await press(page, "Check for updates");
  await expect(page.getByText("Fixes microphone selection.")).toBeVisible();
});

test("a current version is reported only after checking", async ({ page }) => {
  await openDesktop(page, { updates: "current" });
  await press(page, "Settings");
  await expect(page.getByText(/up to date/)).toHaveCount(0);
  await press(page, "Check for updates");
  await expect(page.getByText(/up to date/)).toBeVisible();
});

test("sending is off by default and accepting a different transcript is a separate choice", async ({
  page,
}) => {
  await openDesktop(page);
  await press(page, "Settings");
  const provider = page.getByRole("switch", { name: "Offer OpenAI transcription" });
  await expect(provider).not.toBeChecked();
  await provider.click();
  await press(page, "Today");
  await press(page, "Start practice");
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await press(page, "Ask a follow-up");
  await press(page, "Compare with OpenAI");
  await expect(page.getByText(/0.0045/)).toBeVisible();
  await press(page, "Cancel");
  await expect(page.getByRole("heading", { name: /checkout before deciding/ })).toBeVisible();
  await press(page, "Compare with OpenAI");
  await press(page, "Send this recording");
  await expect(page.getByText("We need to run the tests first.", { exact: true })).toBeVisible();
  await press(page, "Use this transcript");
  await expect(page.getByRole("heading", { name: /test covers/ })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("sends"))).toBe("1");
});

test("partner tone and difficulty survive a restart and a switch to a prepared question", async ({
  page,
}) => {
  await openDesktop(page);
  await press(page, "Settings");
  await page.getByRole("switch", { name: "Friendlier follow-ups" }).check();
  await page.getByRole("switch", { name: "Ask a harder follow-up" }).check();
  await page.reload();
  await press(page, "Start practice");
  await press(page, "Continue without recording");
  await page.getByRole("textbox").fill("People still can’t check out.");
  await press(page, "Continue");
  await press(page, "Ask a follow-up");
  await expect(
    page.getByRole("heading", { name: /talk through a plan for checkout/i }),
  ).toBeVisible();
  await press(page, "Use a prepared question");
  await expect(page.getByRole("heading", { name: /client is counting on us/i })).toBeVisible();
  await press(page, "Use my answer");
  await expect(
    page.getByRole("heading", { name: /talk through a plan for checkout/i }),
  ).toBeVisible();
});

test("jump to the microphone, OpenAI or updates without searching through unrelated options", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page);
  await press(page, "Settings");
  await page.getByRole("switch", { name: "Larger text" }).check();
  for (const name of ["OpenAI", "Microphone", "Updates", "Appearance"]) {
    await press(page, `Go to ${name}`);
    const heading = page.getByRole("heading", { name, exact: true });
    await expect(heading).toBeInViewport();
    await expect(heading).toBeFocused();
  }
});

test("a late shortcut response keeps the theme selected while registration was pending", async ({
  page,
}) => {
  await openDesktop(page);
  await press(page, "Settings");
  await page.evaluate(() => sessionStorage.setItem("delayShortcut", "1"));
  await page.getByLabel("Global shortcut").selectOption("letter");
  await press(page, "Dark");
  await page.evaluate(() => window.dispatchEvent(new Event("allow-shortcut")));
  await expect(page.getByLabel("Shortcut behavior")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("an unsupported global shortcut never claims to be active", async ({ page }) => {
  await openDesktop(page, { mac: false, noShortcut: true });
  await page.evaluate(() =>
    localStorage.setItem("lisani.preferences.v1", JSON.stringify({ shortcut: "letter" })),
  );
  await page.reload();
  await press(page, "Settings");
  await expect(page.getByText(/Global shortcuts aren’t available/)).toBeVisible();
  await expect(page.getByLabel("Shortcut behavior")).toHaveCount(0);
  await press(page, "Try dictation");
  await expect(page.getByRole("button", { name: "Start dictation" })).toBeEnabled();
});
