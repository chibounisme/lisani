import { expect, test } from "@playwright/test";
import { hangUp, openRehearsal } from "./conversation";
import { introduce, openDesktop, press } from "./desktop";
import { stored } from "./features";
import { connect } from "./onboarding";

test.use({ viewport: { width: 760, height: 580 }, deviceScaleFactor: 2 });

test("README personal conversation from setup through discard, feedback and replay", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openDesktop(page, { firstRun: true, mac: true, micAccess: "prompt" });
  await introduce(page);
  await connect(page);
  await press(page, "Allow microphone");
  await press(page, "Finish setup");
  await expect(page.getByRole("button", { name: "Review scene" })).toBeVisible();
  await page.evaluate(() => document.activeViewTransition?.finished);
  await page.mouse.move(2, 2);
  await page.screenshot({
    path: info.outputPath("today.jpg"),
    animations: "disabled",
    quality: 92,
  });
  await openRehearsal(page);
  await press(page, "Start conversation");
  await expect(page.getByRole("heading", { name: "Does Tuesday work for you?" })).toBeVisible();
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(page.locator(".signal-bars")).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Mute microphone" })).toBeInViewport({ ratio: 1 });
  await page.mouse.move(2, 2);
  await page.screenshot({
    path: info.outputPath("recorder.jpg"),
    animations: "disabled",
    quality: 92,
  });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Unmute microphone" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("1");
  await press(page, "Unmute microphone");
  await expect(page.getByRole("meter")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("live-model-reply")));
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  await hangUp(page);
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("2");
  await press(page, "Play answer");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
});

test("README offline path after setup starts no conversation or recording", async ({
  page,
  context,
}) => {
  await openDesktop(page, { firstRun: true });
  await introduce(page);
  await connect(page);
  await context.setOffline(true);
  await press(page, "Finish setup");
  await press(page, "Quick breath");
  await press(page, "Start");
  await expect(page.getByRole("heading", { name: "Get ready" })).toBeVisible();
  await press(page, "Stop");
  await expect(page.getByRole("button", { name: "Quick breath" })).toBeVisible();
  for (const key of ["micStarts", "conversationStarts", "sceneShared"]) {
    expect(await stored(page, key)).toBeNull();
  }
});
