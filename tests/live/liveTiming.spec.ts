import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, ready } from "../support/conversation";
import { press } from "../support/desktop";
import { stored } from "../support/features";
import { latest, reopen, requests, set, settle } from "../support/sessions";

type Fragment = [
  speaker: "input" | "output",
  id: string,
  delta: string,
  startMs: number,
  endMs: number,
];

function deliver(page: Page, ...fragments: Fragment[]) {
  return page.evaluate((items) => {
    for (const [speaker, event_id, delta, start_ms, end_ms] of items) {
      const detail = {
        type: `session.${speaker}_transcript.delta`,
        event_id,
        delta,
        start_ms,
        end_ms,
      };
      window.dispatchEvent(new CustomEvent("live-delta", { detail }));
    }
  }, fragments);
}

test("simultaneous captions retain the caller’s exact words through mute, review and reload", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  const caller = page.locator(".live-caption p").last();
  const listener = page.locator(".live-caption p").first();
  await page.clock.runFor(760);
  await deliver(
    page,
    ["input", "a", " لا، ما", 280, 540],
    ["input", "b", " ما", 260, 570],
    ["output", "one", "All right.", 490, 780],
  );
  await expect(caller).toHaveText("لا، ما ما");
  await expect(caller).toHaveCSS("direction", "rtl");
  await expect(listener).toHaveText("All right.");
  await page.clock.runFor(300);
  await press(page, "Mute");
  await deliver(page, ["input", "b", " ما", 260, 570], ["input", "c", " نحبّش mardi.", 645, 900]);
  const words = "لا، ما ما نحبّش mardi.";
  await expect(caller).toHaveText(words);
  await expect(listener).toHaveText("All right.");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  await hangUp(page);
  await expect.poll(async () => (await requests(page)).length).toBe(1);
  const call = await latest(page);
  const turn = call.turns.find((t) => t.speaker === "you");
  expect(turn).toMatchObject({ startMs: 260, endMs: 900, text: words });
  expect(turn?.fragments?.map((f) => f.text)).toEqual([" لا، ما", " ما", " نحبّش mardi."]);
  expect((await requests(page))[0]?.turns.find((t) => t.speaker === "you")?.text).toBe(words);
  await reopen(page);
  await expect(page.locator('[data-speaker="you"] .utterance').first()).toHaveText(words);
});

test("repeated camera changes preserve continuous audio, stop sending and resume with a visible preview", async ({
  page,
}) => {
  await ready(page);
  await set(page, "cameraAccess");
  await begin(page);
  const preview = page.getByRole("img", { name: "Your camera preview" });
  const button = page.locator(".camera-button");
  await button.click();
  await page.getByRole("dialog").getByRole("button", { name: "Turn on camera" }).click();
  await expect(preview).toBeInViewport();
  await page.clock.runFor(330);
  await button.click();
  await expect(preview).toHaveCount(0);
  await expect.poll(() => stored(page, "recordCamera")).toBe("false");
  await expect.poll(() => stored(page, "liveContext")).toContain("Sharing stopped");
  await deliver(page, ["input", "a", "Thursday", 200, 440]);
  const line = page.locator(".live-caption p").last();
  await expect(line).toHaveText("Thursday");
  await page.clock.runFor(650);
  await button.click();
  await expect(preview).toBeInViewport();
  await page.clock.runFor(350);
  await deliver(page, ["input", "b", " after ten.", 870, 1190]);
  await expect(line).toHaveText("Thursday after ten.");
  expect(await stored(page, "micStarts")).toBe("1");
  await press(page, "Mute");
  await expect.poll(() => stored(page, "recordCamera")).toBe("false");
  await expect(preview).toBeHidden();
  await page.clock.runFor(640);
  await press(page, "Unmute");
  await expect(preview).toBeInViewport();
  await page.clock.runFor(300);
  await expect(line).toHaveText("Thursday after ten.");
  await hangUp(page);
  await expect(page.locator(".conversation-timeline")).toBeVisible();
  const call = await latest(page);
  expect(call.ranges.camera).toHaveLength(3);
  expect(call.ranges.you).toHaveLength(2);
  const mute = call.measures.find((m) => m.kind === "mute");
  expect(mute).toBeDefined();
  expect(mute && mute.endMs - mute.startMs).toBeGreaterThanOrEqual(600);
  const firstSample = call.ranges.you[1]?.[0];
  expect(mute?.endMs).toBe(firstSample);
  expect(call.measures.some((m) => m.kind === "speech" && m.startMs === firstSample)).toBe(true);
  expect(call.turns.find((t) => t.speaker === "you")?.text).toBe("Thursday after ten.");
});

test("a partner reply without words stays replayable and keeps conclusions partial", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await page.clock.runFor(660);
  await deliver(page, ["input", "first", "Thursday instead.", 200, 650]);
  await set(page, "signal", "silent");
  await page.clock.runFor(720);
  await page.evaluate(() => {
    window.simulateLive = async () => ({ output: "" });
  });
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => window.dispatchEvent(new Event("live-model-reply")));
    await page.clock.runFor(220);
  }
  await hangUp(page);
  const call = await settle(page, "partial");
  const missing = call.turns.find((t) => t.speaker === "partner" && !t.text);
  expect(missing).toBeDefined();
  expect(missing && missing.endMs - missing.startMs).toBeGreaterThan(900);
  expect(call.review?.goal).toBeUndefined();
  expect((await requests(page))[0]?.complete).toBe(false);
  const line = page.locator('[data-speaker="partner"] .spoken').last();
  await expect(line).toContainText("No caption");
  await line.click();
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
});

test("unmuting resumes the audio clock and a second blur cancels a delayed resume", async ({
  page,
}) => {
  await ready(page);
  await page.evaluate(() => {
    const create = AudioContext.prototype.createConstantSource;
    AudioContext.prototype.createConstantSource = function () {
      window.addEventListener(
        "suspend-test-context",
        () => {
          Object.defineProperty(this, "state", { value: "suspended", writable: true });
          this.resume = async () => {
            sessionStorage.setItem("resuming", "true");
            await new Promise((resolve) =>
              window.addEventListener("resume-test-context", resolve, { once: true }),
            );
            Object.defineProperty(this, "state", { value: "running" });
          };
        },
        { once: true },
      );
      return create.call(this);
    };
  });
  await begin(page);
  await press(page, "Mute");
  await page.evaluate(() => window.dispatchEvent(new Event("suspend-test-context")));
  await press(page, "Unmute");
  await expect.poll(() => stored(page, "resuming")).toBe("true");
  await page.evaluate(() => {
    window.dispatchEvent(new Event("blur"));
    window.dispatchEvent(new Event("resume-test-context"));
  });
  await page.clock.runFor(230);
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  expect(await stored(page, "micStarts")).toBe("1");
  await press(page, "Unmute");
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "micStarts")).toBe("2");
});

test("rereading an earlier caption survives meter activity and a new clause", async ({ page }) => {
  await ready(page);
  await begin(page);
  const line = page.locator(".live-caption p").last();
  await deliver(page, [
    "input",
    "clause",
    "I have a question about the Friday meeting. ".repeat(18),
    400,
    1100,
  ]);
  await expect(line).toContainText("Friday meeting");
  await expect.poll(() => line.evaluate((n) => n.scrollTop)).toBeGreaterThan(0);
  await line.evaluate((n) => {
    n.scrollTop = 0;
  });
  await page.clock.runFor(1000);
  await expect.poll(() => line.evaluate((n) => n.scrollTop)).toBe(0);
  await deliver(page, ["input", "correction", "I mean Thursday.", 1130, 1410]);
  await page.clock.runFor(500);
  await expect(line).toContainText("Thursday.");
  expect(await line.evaluate((n) => n.scrollTop)).toBe(0);
  await line.evaluate((n) => {
    n.scrollTop = n.scrollHeight;
  });
  await page.clock.runFor(350);
  await deliver(page, [
    "input",
    "second",
    "Can we choose a different time? ".repeat(4),
    1450,
    1900,
  ]);
  await expect
    .poll(() => line.evaluate((n) => Math.abs(n.scrollTop + n.clientHeight - n.scrollHeight)))
    .toBeLessThan(2);
});
