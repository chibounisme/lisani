import { expect, test } from "@playwright/test";
import { openDesktop, press } from "./desktop";
import { stored } from "./features";

test.use({ viewport: { width: 760, height: 580 }, deviceScaleFactor: 2 });

test("README sample call from setup through discard, feedback and replay", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openDesktop(page, { firstRun: true, mac: true, micAccess: "prompt" });
  await press(page, "Add key");
  await press(page, "Use OpenAI");
  await press(page, "Allow microphone");
  await press(page, "Done");
  await press(page, "Start sample call");
  await expect(page.getByRole("heading", { name: "Does Tuesday work for you?" })).toBeVisible();
  await press(page, "Start speaking");
  await expect(page.getByRole("log")).toContainText("I would wait until Thursday");
  await expect(page.locator(".signal-bars")).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Done speaking" })).toBeInViewport({ ratio: 1 });
  await page.mouse.move(2, 2);
  await page.screenshot({
    path: info.outputPath("recorder.jpg"),
    animations: "disabled",
    quality: 92,
  });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Start speaking" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("1");
  await press(page, "Start speaking");
  await press(page, "Done speaking");
  await expect(page.getByRole("heading", { name: /Thursday/ })).toBeVisible();
  await press(page, "End with feedback");
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("3");
  await press(page, "Play answer");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
});

test("README offline path needs no provider or microphone", async ({ page, context }) => {
  await openDesktop(page, { firstRun: true, denied: true, speech: "unavailable" });
  await context.setOffline(true);
  await press(page, "Skip to Today");
  await press(page, "Quick breath");
  await press(page, "Start");
  await expect(page.getByRole("heading", { name: "Get ready" })).toBeVisible();
  await press(page, "Done");
  await expect(page.getByRole("button", { name: "Quick breath" })).toBeVisible();
  for (const key of ["micStarts", "conversationStarts", "sceneShared"]) {
    expect(await stored(page, key)).toBeNull();
  }
});
