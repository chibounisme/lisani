import { expect, test } from "@playwright/test";
import { begin, ready, reply } from "../support/conversation";
import { press } from "../support/desktop";
import { stored } from "../support/features";

test("mute closes input and a new capture owns the next reply", async ({ page }) => {
  await ready(page);
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "micStarts")).toBe("1");
  const mic = page.locator(".record-button");
  await expect(mic).toHaveAccessibleName("Mute");
  await expect(mic).not.toHaveAttribute("aria-pressed");
  await press(page, "Mute");
  await expect(mic).toHaveAccessibleName("Unmute");
  await expect(mic).not.toHaveAttribute("aria-pressed");
  await expect.poll(() => stored(page, "micStops")).toBe("1");
  await expect(page.locator(".camera-button")).toBeDisabled();
  await expect(page.getByRole("meter")).toHaveCount(0);
  await page.clock.runFor(500);
  expect(await stored(page, "micStarts")).toBe("1");
  await press(page, "Unmute");
  await expect(mic).toHaveAccessibleName("Mute");
  await reply(page);
  expect(await stored(page, "micStarts")).toBe("2");
  await press(page, "Mute");
  await expect.poll(() => stored(page, "micStops")).toBe("2");
  await expect(page.getByRole("meter")).toHaveCount(0);
});

test("sharing video never cycles a healthy microphone or unmutes a paused one", async ({
  page,
}) => {
  await ready(page);
  await page.evaluate(() => sessionStorage.setItem("cameraAccess", "yes"));
  await begin(page);
  const camera = page.locator(".camera-button");
  await expect(camera).toHaveAccessibleName("Turn on camera");
  await expect(camera).not.toHaveAttribute("aria-pressed");
  await expect(camera).toHaveAccessibleDescription(/OpenAI/);
  await camera.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(camera).toHaveAccessibleName("Turn off camera");
  await expect(camera).not.toHaveAttribute("aria-pressed");
  await expect(page.getByRole("img", { name: "Your camera preview" })).toBeVisible();
  expect(await stored(page, "micStarts")).toBe("1");
  await expect(page.getByRole("meter")).toBeVisible();
  await press(page, "Mute");
  await expect.poll(() => stored(page, "recordCamera")).toBe("false");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  expect(await stored(page, "micStarts")).toBe("1");
});

test("a quiet interval leaves the microphone available through a brief acknowledgment", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await page.evaluate(() => sessionStorage.setItem("noSpeech", "yes"));
  await expect(page.getByRole("meter")).toHaveAttribute("value", "0");
  await reply(page);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.evaluate(() => sessionStorage.removeItem("noSpeech"));
  await expect(page.getByRole("meter")).toHaveAttribute("value", "50");
  expect(await stored(page, "micStarts")).toBe("1");
});
