import { expect, type Page, test } from "@playwright/test";
import { press } from "./desktop";
import { enable, options, recording } from "./dictate";
import { command, stored } from "./features";

async function insert(page: Page, id = 1) {
  await command(page, "dictate");
  await recording(page);
  await expect.poll(() => stored(page, "micStarts")).toBe(String(id));
  await command(page, "dictation-stop");
  await expect.poll(() => stored(page, "reviewId")).toBe(String(id));
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test("review waits for a request and the speaker can ask for pacing feedback", async ({ page }) => {
  await enable(page, { mac: true }, true);
  await press(page, "Settings");
  await press(page, "Coaching");
  await page.getByRole("switch", { name: "Use OpenAI" }).check();
  await press(page, "Today");
  await insert(page);
  expect(await stored(page, "reveal")).toBe("false");
  expect(await stored(page, "studio")).toBe("idle");
  expect(await stored(page, "request_coaching")).toBeNull();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("Thursday");
  await command(page, "review-last");
  const review = page.getByRole("dialog", { name: "Review dictation" });
  await expect(review).toContainText("Meet me on Thursday.");
  await expect(review).toContainText("two minutes of inactivity");
  await press(page, "Play answer");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await press(page, "Pause playback");
  await press(page, "Ask OpenAI…");
  await press(page, "Use key until I quit");
  await page.getByRole("checkbox", { name: "Include timing" }).check();
  await page.getByRole("combobox", { name: "Focus" }).selectOption("pacing");
  expect(await stored(page, "request_coaching")).toBeNull();
  await press(page, "Send this text");
  await expect(page.getByText("Try this next")).toBeVisible();
  await press(page, "Replay pause at 0:01");
  expect(await stored(page, "coachingGoal")).toBe("pacing");
  expect(await stored(page, "sends")).toBeNull();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => stored(page, "studio")).toBe("idle");
  await command(page, "review-last");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await press(page, "Progress");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
});

test("failing to keep the optional replay leaves the inserted text alone", async ({ page }) => {
  await enable(page, { mac: true }, true);
  await page.evaluate(() => sessionStorage.setItem("failReview", "yes"));
  await command(page, "dictate");
  await recording(page);
  await command(page, "dictation-stop");
  await expect(page.getByRole("alert")).toContainText("Text inserted");
  expect(await stored(page, "inserted")).toBe("once");
  expect(await stored(page, "reviewId")).toBeNull();
  await expect(page.getByRole("button", { name: "Copy text" })).toHaveCount(0);
  await expect.poll(() => stored(page, "studio")).toBe("idle");
});

test("review stays open while playing and expires after two idle minutes", async ({ page }) => {
  await page.clock.install();
  await enable(page, { mac: true }, true);
  await insert(page);
  await command(page, "review-last");
  await press(page, "Play answer");
  const pause = page.getByRole("button", { name: "Pause playback" });
  await expect(pause).toBeVisible();
  await page.clock.fastForward(121000);
  await expect(pause).toBeVisible();
  await pause.click();
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  await page.clock.fastForward(121000);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => stored(page, "studio")).toBe("idle");
});

for (const via of ["button", "timeout", "disable", "discard", "practice", "next", "native"]) {
  test(`the parked take is consumed by ${via}`, async ({ page }) => {
    if (via === "timeout") await page.clock.install();
    await enable(page, { mac: true }, true);
    await insert(page);
    if (via === "next") {
      await insert(page, 2);
      await page.evaluate(() =>
        window.dispatchEvent(new CustomEvent("expire-review", { detail: 1 })),
      );
      await command(page, "review-last");
      await expect(page.getByRole("dialog")).toContainText("Meet me on Thursday.");
      await press(page, "Close");
    } else if (via === "practice") {
      await press(page, "Start practice");
      await press(page, "End practice");
    }
    await options(page);
    const review = page.getByRole("button", { name: "Review last dictation" });
    if (via === "button") {
      await review.click();
      await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
      await press(page, "Close");
    } else if (via === "timeout") {
      await expect(review).toBeVisible();
      await page.clock.fastForward(121000);
    } else if (via === "disable") {
      await page.getByRole("switch", { name: "Review my delivery" }).uncheck();
    } else if (via === "discard") {
      await press(page, "Discard last dictation");
    } else if (via === "native") {
      await page.evaluate(() => {
        sessionStorage.removeItem("reviewId");
        window.dispatchEvent(new CustomEvent("expire-review", { detail: 1 }));
      });
    }
    await expect(review).toHaveCount(0);
    await expect.poll(() => stored(page, "reviewId")).toBeNull();
    await command(page, "review-last");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
}

test("a cancelled shortcut during a model check clears the previous review", async ({ page }) => {
  await enable(page, { mac: true }, true);
  await insert(page);
  await page.evaluate(() => sessionStorage.setItem("holdLookup", "next"));
  await command(page, "dictate-hold");
  await expect.poll(() => stored(page, "holdLookup")).toBe("pending");
  await command(page, "dictation-release");
  await expect(page.locator(".shell")).not.toHaveAttribute("inert", "");
  await expect.poll(() => stored(page, "reviewId")).toBeNull();
  await page.evaluate(() => window.dispatchEvent(new Event("allow-lookup")));
  expect(await stored(page, "micStarts")).toBe("1");
});
