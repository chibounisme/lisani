import { expect, test } from "@playwright/test";
import { begin, ready, review } from "./conversation";
import { press } from "./desktop";
import { command, enlargeText, stored } from "./features";

test("practice controls stay with the task and leave the window edge clear", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await ready(page, { openai: "gpt-6-luna" }, { mac: true });
  await enlargeText(page);
  async function checkStep(exitName: string) {
    await expect(page.getByRole("banner")).toHaveCount(0);
    await expect(page.locator("[data-tauri-drag-region]")).toBeEmpty();
    const exit = page.getByRole("main").getByRole("button", { name: exitName, exact: true });
    await expect(exit).toBeVisible();
    await expect(page.getByLabel("Conversation model")).toHaveCount(0);
    return exit;
  }
  await checkStep("End practice");
  await begin(page);
  const end = await checkStep("End conversation");
  await expect(end).toBeInViewport({ ratio: 1 });
  const speak = page.getByRole("button", { name: "Start speaking" });
  const top = (await speak.boundingBox())?.y;
  expect((await end.boundingBox())?.y).toBe(top);
  await expect(end).toHaveText("");
  await speak.click();
  await expect(page.getByRole("log")).toBeVisible();
  await expect(page.getByRole("button", { name: "OpenAI settings" })).toHaveCount(0);
  const done = page.getByRole("button", { name: "Review transcript" });
  expect((await done.boundingBox())?.y).toBe(top);
  await done.click();
  await expect(page.getByRole("button", { name: "Send transcript" })).toBeVisible();
  await checkStep("End practice");
  await page.keyboard.press("Escape");
  await press(page, "Continue");
  await press(page, "Send transcript");
  await press(page, "End conversation");
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await checkStep("End practice");
  await press(page, "Finish");
  await expect(page.getByRole("heading", { name: "Finish practice" })).toBeVisible();
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "End practice" })).toHaveCount(0);
});

test("Escape closes partner setup before leaving an empty practice", async ({ page }) => {
  await ready(page);
  await press(page, "OpenAI settings");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "OpenAI settings", exact: true })).toBeFocused();
  expect(await stored(page, "studio")).toBe("busy");
  await page.keyboard.press("Escape");
  await expect.poll(() => stored(page, "studio")).toBe("idle");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("ending review keeps answers until discard is confirmed beside Finish", async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await review(page, { mac: true });
  await enlargeText(page);
  const end = page.getByRole("button", { name: "End practice" });
  const discard = page.getByRole("button", { name: "Discard session" });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Continue" })).toBeFocused();
  await expect(discard).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(end).toBeFocused();
  await end.click();
  await press(page, "Continue");
  await expect(end).toBeFocused();
  await end.click();
  await press(page, "Finish");
  await expect(discard).toHaveCount(0);
  await press(page, "Back to review");
  await expect(page.getByRole("button", { name: "Play answer" })).toBeEnabled();
  await end.click();
  await page.evaluate(() => sessionStorage.setItem("refuseClear", "1"));
  await discard.click();
  await expect(page.getByRole("alert")).toContainText("release audio");
  await expect(page.getByRole("alert")).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Continue" })).toBeFocused();
  expect(await stored(page, "studio")).toBe("busy");
  await page.evaluate(() => sessionStorage.removeItem("refuseClear"));
  await discard.click();
  await expect.poll(() => stored(page, "studio")).toBe("idle");
  await press(page, "Progress");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
});

test("a window close supersedes the inline end choice and can be cancelled", async ({ page }) => {
  await review(page);
  await press(page, "End practice");
  await command(page, "quit");
  const quit = page.getByRole("dialog", { name: "Quit Lisani?" });
  await expect(quit.getByRole("button")).toHaveText(["Continue", "Discard and quit"]);
  await expect(quit.getByRole("button", { name: "Continue" })).toBeFocused();
  await expect(page.getByText("Discard session")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "End practice" })).toBeEnabled();
  expect(await stored(page, "studio")).toBe("busy");
});
