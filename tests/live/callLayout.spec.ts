import { expect, test } from "@playwright/test";
import { ready } from "../support/conversation";
import { press } from "../support/desktop";
import { enlargeText, stored } from "../support/features";

const reply =
  "I can set aside some time for the project next week. Would you like to walk through the new schedule together and pick a day for the first rehearsal?";

for (const compact of [false, true]) {
  test(`a wrapped reply keeps the title and controls still with ${compact ? "larger" : "normal"} text`, async ({
    page,
  }) => {
    if (compact) await page.setViewportSize({ width: 760, height: 580 });
    await page.emulateMedia({
      colorScheme: compact ? "light" : "dark",
      reducedMotion: "no-preference",
    });
    await ready(page, { mode: "natural" });
    if (compact) await enlargeText(page);
    await page.evaluate((text) => {
      sessionStorage.setItem("conversationDelay", "opening");
      sessionStorage.setItem("conversationText", text);
    }, reply);
    await press(page, "Start");
    await expect.poll(() => stored(page, "conversationState")).toBe("waiting");
    await page.evaluate(() => document.activeViewTransition?.finished);
    const logo = page.locator(".focus .call-header strong");
    const controls = page.locator(".call-controls");
    const mark = await logo.boundingBox();
    const row = await controls.boundingBox();
    await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
    await expect(page.locator(".live-caption p").first()).toHaveText(reply);
    expect(await logo.boundingBox()).toEqual(mark);
    await expect(page.getByRole("meter")).toBeVisible();
    const prompt = page.locator(".live-caption p").first();
    await expect(prompt).toBeInViewport({ ratio: 0.99 });
    expect(await prompt.evaluate((h) => h.scrollHeight - h.clientHeight)).toBeLessThanOrEqual(1);
    await expect(logo).toBeInViewport({ ratio: 0.99 });
    const signal = page.locator(".signal-bars");
    await expect(signal).toBeInViewport({ ratio: 0.99 });
    await expect(controls).toBeInViewport({ ratio: 0.99 });
    const text = await prompt.boundingBox();
    const bars = await signal.boundingBox();
    if (!mark || !text || !bars) throw new Error("Missing call content");
    expect(mark.y + mark.height).toBeLessThan(text.y);
    expect(text.y + text.height).toBeLessThan(bars.y);
    expect(await logo.boundingBox()).toEqual(mark);
    expect(await controls.boundingBox()).toEqual(row);
  });
}
