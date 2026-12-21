import { expect, test } from "@playwright/test";
import { ready } from "./conversation";
import { press } from "./desktop";
import { enlargeText, stored } from "./features";

const reply =
  "I can set aside some time for the project next week. Would you like to walk through the new schedule together and pick a day for the first rehearsal?";

for (const compact of [false, true]) {
  test(`a wrapped reply keeps the mark and controls still with ${compact ? "larger" : "normal"} text`, async ({
    page,
  }) => {
    if (compact) await page.setViewportSize({ width: 760, height: 580 });
    await page.emulateMedia({
      colorScheme: compact ? "light" : "dark",
      reducedMotion: "no-preference",
    });
    await ready(page, { mode: "natural" }, { mac: true });
    if (compact) await enlargeText(page);
    await page.evaluate((text) => {
      sessionStorage.setItem("conversationDelay", "opening");
      sessionStorage.setItem("conversationText", text);
    }, reply);
    await press(page, "Start conversation");
    await expect.poll(() => stored(page, "conversationState")).toBe("waiting");
    await page.evaluate(() => document.activeViewTransition?.finished);
    const logo = page.locator(".focus .app-logo");
    const controls = page.locator(".call-controls");
    const mark = await logo.boundingBox();
    const row = await controls.boundingBox();
    await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
    await expect(page.locator(".spoken-line")).toHaveText(reply);
    expect(await logo.boundingBox()).toEqual(mark);
    await expect(page.getByRole("meter")).toBeVisible();
    const prompt = page.getByRole("heading", { name: reply });
    await expect(prompt).toBeInViewport({ ratio: 1 });
    expect(await prompt.evaluate((h) => h.scrollHeight - h.clientHeight)).toBeLessThanOrEqual(1);
    await expect(logo).toBeInViewport({ ratio: 1 });
    const signal = page.locator(".signal-bars");
    await expect(signal).toBeInViewport({ ratio: 1 });
    await expect(controls).toBeInViewport({ ratio: 1 });
    const text = await prompt.boundingBox();
    const bars = await signal.boundingBox();
    if (!mark || !text || !bars) throw new Error("Missing call content");
    expect(mark.y + mark.height).toBeLessThan(text.y);
    expect(text.y + text.height).toBeLessThan(bars.y);
    expect(await logo.boundingBox()).toEqual(mark);
    expect(await controls.boundingBox()).toEqual(row);
  });
}
