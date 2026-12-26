import { expect, test } from "@playwright/test";
import { hangUp, openRehearsal } from "./conversation";
import { openDesktop, press } from "./desktop";
import { stored } from "./features";
import { connect } from "./onboarding";

test.use({ viewport: { width: 760, height: 580 }, deviceScaleFactor: 2 });

test("first conversation from setup through mute, feedback and replay", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openDesktop(page, { firstRun: true, mac: true, micAccess: "prompt" });
  await press(page, "Get started");
  await connect(page);
  await press(page, "Allow microphone");
  await press(page, "Done");
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
  await page.evaluate(() => document.activeViewTransition?.finished);
  await openRehearsal(page);
  await press(page, "Start");
  await expect(page.getByRole("heading", { name: "Does Tuesday work for you?" })).toBeVisible();
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(page.locator(".signal-bars")).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Mute" })).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("1");
  await press(page, "Unmute");
  await expect(page.getByRole("meter")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("live-model-reply")));
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("2");
  await hangUp(page);
  await expect(page.getByRole("heading", { name: "Review", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Partner feedback" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("3");
  await press(page, "Answers");
  await press(page, "Play answer");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
});

test("offline practice after setup starts no conversation or recording", async ({
  page,
  context,
}) => {
  await openDesktop(page, { firstRun: true });
  await press(page, "Get started");
  await connect(page);
  await context.setOffline(true);
  await press(page, "Done");
  await press(page, "Breathing");
  await press(page, "Start");
  await expect(page.getByRole("heading", { name: "Get ready" })).toBeVisible();
  await press(page, "Stop");
  await expect(page.getByRole("button", { name: "Breathing" })).toBeVisible();
  for (const key of ["micStarts", "conversationStarts", "sceneShared"]) {
    expect(await stored(page, key)).toBeNull();
  }
});
