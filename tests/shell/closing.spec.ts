import { expect, test } from "@playwright/test";
import { review } from "../support/conversation";
import { press } from "../support/desktop";
import { command, stored } from "../support/features";
import { latest, requests, set, settle } from "../support/sessions";

test("quitting waits for a pending note to reach the archive", async ({ page }) => {
  await review(page);
  await settle(page);
  await page.evaluate(() => {
    const previous = window.archive;
    window.archive = (cmd, args) => {
      if (cmd !== "archive_update") return previous(cmd, args);
      return new Promise((resolve) => {
        sessionStorage.setItem("saveWaiting", "true");
        window.addEventListener("save-note", () => resolve(previous(cmd, args)), { once: true });
      });
    };
  });
  await press(page, "Private reflection");
  await page.getByLabel("Private note").fill("That call had a good ending.");
  await press(page, "Save changes");
  await expect.poll(() => stored(page, "saveWaiting")).toBe("true");
  await expect.poll(() => stored(page, "protectedChanges")).toBe("true");
  await command(page, "save-before-quit");
  await page.clock.runFor(500);
  await expect(page.getByRole("dialog")).toContainText("Saving your changes");
  expect(await stored(page, "studio")).not.toBe("quit");
  await page.evaluate(() => window.dispatchEvent(new Event("save-note")));
  await expect.poll(() => stored(page, "studio")).toBe("quit");
  expect((await latest(page)).reflection).toBe("That call had a good ending.");
  expect(await requests(page)).toHaveLength(1);
});

test("after a write fails, quitting is reversible until the speaker chooses to discard", async ({
  page,
}) => {
  await review(page);
  await settle(page);
  await press(page, "Private reflection");
  await page.getByLabel("Private note").fill("Keep this.");
  await set(page, "archiveFailure", "archive_update");
  await press(page, "Save changes");
  await expect(page.getByRole("alert")).toContainText("latest changes");
  await command(page, "save-before-quit");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Some changes haven’t been saved");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(await stored(page, "studio")).toBe("idle");
  await command(page, "save-before-quit");
  await press(page, "Quit without saving");
  await expect.poll(() => stored(page, "studio")).toBe("quit");
  expect((await latest(page)).reflection).toBeUndefined();
});
