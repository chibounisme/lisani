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
