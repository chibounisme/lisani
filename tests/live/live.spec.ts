import { expect, test } from "@playwright/test";
import { begin, hangUp, ready, reply } from "../support/conversation";
import { press } from "../support/desktop";
import { stored } from "../support/features";

test("live bars move vertically in place and settle when the microphone goes quiet", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await ready(page);
  await begin(page);
  const bars = page.locator(".signal .signal-bars span");
  await expect(bars).toHaveCount(49);
  const position = () =>
    bars.evaluateAll((row) =>
      row.map((bar) => {
        const { x, y, height } = bar.getBoundingClientRect();
        return { x, center: Math.round(y + height / 2), height };
      }),
    );
  const active = await position();
  const center = active[24];
  if (!center) throw new Error("No center bar");
  expect(center.height).toBeGreaterThan(12);
  expect(active[0]?.height).toBeLessThan(center.height);
  expect(active[21]?.height).toEqual(active[27]?.height);
  await page.evaluate(() => sessionStorage.setItem("signal", "silent"));
  await expect(bars.nth(24)).toHaveCSS("height", "3px");
  expect(await position()).toEqual(active.map((bar) => ({ ...bar, height: 3 })));
  await page.evaluate(() => sessionStorage.removeItem("signal"));
  await expect.poll(position).toEqual(active);
  await press(page, "Mute");
  await expect(bars).toHaveCount(0);
});

test("input warnings stay visible without system recognition", async ({ page }) => {
  await ready(page);
  await begin(page);
  await page.evaluate(() => sessionStorage.setItem("signal", "clip"));
  await expect(page.getByText(/sound is breaking up/)).toBeVisible();
  await press(page, "Dismiss this tip");
  await page.clock.runFor(600);
  await expect(page.getByText(/sound is breaking up/)).toHaveCount(0);
  await reply(page);
  await expect(page.locator(".live-caption p").last()).toContainText("checkout");
  await hangUp(page);
  await expect(page.getByRole("region", { name: "Conversation timeline" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Play conversation" })).toBeEnabled();
});

test("immediate cancel skips conversion and validation of a very short recording", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("justOpened", "1"));
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  expect(await stored(page, "finished")).toBeNull();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.evaluate(() => sessionStorage.removeItem("justOpened"));
  await press(page, "Unmute");
  await expect(page.getByRole("meter")).toBeVisible();
});

test("overlap, repeated sounds and late caller fragments survive through hangup", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await page.evaluate(() => {
    sessionStorage.setItem("finalReading", "I I");
    sessionStorage.setItem("lateReading", " mean الخميس.");
    sessionStorage.setItem("finalDelta", "D’accord.");
  });
  await reply(page);
  const you = page.locator(".live-caption p").last();
  await expect(you).toHaveText("I I");
  await page.clock.runFor(1400);
  await expect(you).toHaveText("I I mean الخميس.");
  await expect(page.locator(".live-caption p").first()).toContainText("Thursday");
  await hangUp(page);
  const caller = page.locator('[data-speaker="you"] .utterance');
  await expect(caller).toHaveText(["I I mean الخميس.", "D’accord."]);
  expect(await stored(page, "conversationReplies")).toBe("2");
});

test("the caller has a live caption even when no opening or reply has arrived", async ({
  page,
}) => {
  await ready(page);
  await page.evaluate(() => sessionStorage.setItem("conversationDelay", "opening"));
  await press(page, "Start");
  await expect(page.getByRole("meter")).toBeVisible();
  await page.evaluate(() => {
    const fragment = {
      type: "session.input_transcript.delta",
      delta: "B-b-bonjour.",
      event_id: "one",
      start_ms: 0,
      end_ms: 120,
    };
    for (let n = 0; n < 2; n++)
      window.dispatchEvent(new CustomEvent("live-delta", { detail: fragment }));
  });
  await expect(page.locator(".live-caption p").last()).toHaveText("B-b-bonjour.");
  await expect(page.locator(".live-caption p").first()).toHaveText("");
  await page.evaluate(() => window.dispatchEvent(new Event("conversation-continue")));
  await expect(page.locator(".live-caption p").first()).toContainText("Tuesday");
  await expect(page.locator(".live-caption p").last()).toHaveText("B-b-bonjour.");
});
