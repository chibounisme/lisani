import { expect, test } from "@playwright/test";
import { hangUp, openRehearsal } from "../support/conversation";
import { openDesktop, press } from "../support/desktop";
import { stored } from "../support/features";
import { connect } from "../support/onboarding";
import { requests, settle } from "../support/sessions";

test.use({ viewport: { width: 760, height: 580 }, deviceScaleFactor: 2 });

test("first conversation from setup through mute, feedback and replay", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openDesktop(page, { firstRun: true, micAccess: "prompt" });
  await press(page, "Get started");
  await connect(page);
  await press(page, "Allow microphone");
  await press(page, "Done");
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
  await page.evaluate(() => document.activeViewTransition?.finished);
  await openRehearsal(page);
  await press(page, "Start");
  const partner = page.getByRole("group", { name: "Partner", exact: true });
  await expect(partner).toContainText("Does Tuesday work for you?");
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(page.locator(".signal-bars")).toBeInViewport({ ratio: 1 });
  const controls = page.locator(".call-controls");
  await expect(controls.getByRole("button")).toHaveCount(3);
  await expect(controls.locator(".lucide-square, .lucide-send")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Mute" })).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("1");
  await press(page, "Unmute");
  await expect(page.getByRole("meter")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("live-model-reply")));
  await expect(partner).toContainText(/Thursday/);
  await expect(page.getByRole("group", { name: "You", exact: true })).toContainText("checkout");
  expect(await stored(page, "conversationReplies")).toBe("2");
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "micStarts")).toBe("2");
  await press(page, "End call");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("meter")).toHaveCount(0);
  await press(page, "Cancel");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  await hangUp(page);
  await expect(page.getByRole("region", { name: "Conversation timeline" })).toBeVisible();
  await settle(page);
  expect(await stored(page, "conversationReplies")).toBe("2");
  const jobs = await requests(page);
  expect(jobs).toHaveLength(1);
  expect(jobs[0]?.model).toBe("gpt-6.3-astra");
  await press(page, "Play conversation");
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
