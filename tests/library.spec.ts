import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { command } from "./features";

test("browse twelve prompts alongside guided practice or narrow the library to one skill", async ({
  page,
}) => {
  await openDesktop(page);
  await expect(page.getByRole("button", { name: "Speak freely" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /Ship or wait/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Pace a sentence" })).toBeVisible();
  await expect(page.getByRole("button", { name: "New rehearsal" })).toHaveCount(0);
  await press(page, "Practice");
  await expect(page.getByRole("button", { name: "Speak freely" })).toHaveCount(0);
  const items = page.getByRole("main").locator(".exercise-row");
  await expect(page.getByRole("button", { name: "Practice call", exact: true })).toBeVisible();
  await expect(items).toHaveCount(12);
  await press(page, "Everyday life");
  await expect(items).toHaveCount(3);
  await items.first().click();
  await expect(page.getByRole("main", { name: "Move an appointment" })).toBeVisible();
  await press(page, "End practice");
  await expect(items).toHaveCount(3);
  await press(page, "Hide sidebar");
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await press(page, "Show sidebar");
  await expect(page.getByRole("navigation")).toBeVisible();
});

test("a saved recording remains playable after its exercise leaves the library", async ({
  page,
}) => {
  await openDesktop(page);
  await page.evaluate(() => {
    const bridge = Reflect.get(window, "__TAURI_INTERNALS__");
    return bridge.invoke("save_session", {
      request: {
        summary: {
          exercise: "free",
          followUp: false,
          durationMs: 17000,
          speechMs: null,
          wpm: null,
          gaps: null,
        },
        audioId: 1,
        transcript: "Let's move the meeting to Friday.",
      },
    });
  });
  await command(page, "free");
  await expect(page.getByRole("button", { name: "Start practice" })).toBeVisible();
  await press(page, "Progress");
  await page.getByRole("button", { name: /Voice recording/ }).click();
  const entry = page.getByRole("dialog", { name: "Voice recording" });
  await expect(entry).toContainText("Let's move the meeting to Friday.");
  await press(page, "Play answer");
  await expect(entry.getByRole("button", { name: "Pause playback" })).toBeVisible();
});

test("a rehearsal uses the listener and goal without saving either", async ({ page }) => {
  await openDesktop(page);
  await command(page, "rehearsal");
  const begin = page.getByRole("button", { name: "Begin rehearsal" });
  await expect(begin).toBeDisabled();
  await page.getByLabel("What’s happening?").fill("The reading room will close tomorrow.");
  await page.getByLabel("Who’s listening?").fill("a librarian");
  await page.getByLabel("What do you want to happen?").fill("Agree on another time.");
  await begin.click();
  await expect(page.getByRole("heading", { name: /a librarian/ })).toBeVisible();
  await press(page, "Give me a cue");
  await expect(page.getByText(/Agree on another time/)).toBeVisible();
  await page.reload();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("librarian");
});

test("choose, cancel, install and remove the English model in Settings", async ({ page }) => {
  await openDesktop(page, { model: "missing" });
  await press(page, "Settings");
  await expect(page.getByText(/148 MB/).first()).toBeVisible();
  await press(page, "Download English");
  await expect(page.getByRole("progressbar")).toBeVisible();
  await press(page, "Cancel download");
  await press(page, "Download English");
  await expect(page.getByText("Installed on this device")).toBeVisible();
  await press(page, "Remove English");
  await press(page, "Remove download");
  await expect(page.getByRole("button", { name: "Download English" })).toBeVisible();
  await press(page, "Today");
  await press(page, "Start practice");
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(page.getByText(/Add English to transcribe this recording/)).toBeVisible();
  await press(page, "Ask a follow-up");
  await expect(page.getByText("Prepared follow-up")).toBeVisible();
  await press(page, "Play answer");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
});
