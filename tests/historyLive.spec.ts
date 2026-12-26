import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { begin, hangUp, ready, reply } from "./conversation";
import { press } from "./desktop";
import { enlargeText, stored } from "./features";

async function sample(page: Page, camera = false) {
  await ready(page, {}, { mac: true });
  const jpeg = camera ? readFileSync("src-tauri/src/camera/gray.jpg", "base64") : undefined;
  await page.evaluate((jpeg) => {
    sessionStorage.setItem("finalReading", "I I has a meeting on Thursday.");
    sessionStorage.setItem(
      "liveMarkers",
      "Marker Grammar answer one. Original I has. Replacement I have. Marker Restart answer one. At on Thursday. Marker Visual answer one. At missing phrase.",
    );
    if (jpeg) {
      sessionStorage.setItem("cameraAccess", "yes");
      sessionStorage.setItem("liveFrames", JSON.stringify([{ atMs: 0, jpeg }]));
    }
  }, jpeg);
  await begin(page);
  if (camera) {
    await press(page, "Turn on camera");
    await page.getByRole("dialog").getByRole("button", { name: "Turn on camera" }).click();
    await expect(page.getByRole("button", { name: "Turn off camera" })).toBeVisible();
  }
  await reply(page);
  await hangUp(page);
  await press(page, "Answers");
  await expect(page.getByRole("heading", { name: "Moments to review" })).toBeVisible();
  await expect(page.getByText("I have", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /visible movement/ })).toHaveCount(0);
}

async function reopen(page: Page) {
  await press(page, "Save");
  await press(page, "Progress");
  await page.context().setOffline(true);
  await page.getByRole("button", { name: /Saved practice/ }).click();
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
}

test("an offline replay retains speaker decisions and the anchored suggestion", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await sample(page);
  await enlargeText(page);
  const repeat = page.locator(".checkpoint").filter({ hasText: "Repeated sound or word" });
  const restart = page.locator(".checkpoint").filter({ hasText: "Possible restart" });
  await repeat.getByRole("button", { name: "Keep" }).click();
  await restart.getByRole("button", { name: "Dismiss" }).click();
  await expect(repeat.getByText("Confirmed")).toBeVisible();
  await press(page, "Finish");
  await page.getByRole("combobox", { name: "Recordings" }).selectOption("one");
  await expect(page.getByLabel(/Camera frames/)).toHaveCount(0);
  await page.getByLabel("Transcript").check();
  await reopen(page);
  await expect(repeat.getByText("Confirmed")).toBeVisible();
  await expect(restart).toHaveCount(0);
  await expect(page.getByText("I have", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Grammar suggestion/ }).click();
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  expect(await stored(page, "conversationReplies")).toBe("3");
  expect(
    await page.locator(".saved").evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBe(true);
});

for (const camera of [false, true]) {
  test(`keeping a recording without words ${camera ? "with" : "without"} separate consent for camera frames`, async ({
    page,
  }) => {
    await sample(page, true);
    const frame = page.getByRole("img", { name: "Frame from your answer" });
    await expect(frame).toBeVisible();
    await press(page, "Finish");
    const audio = page.getByRole("combobox", { name: "Recordings" });
    const keep = page.getByLabel(/Camera frames/);
    await expect(keep).toHaveCount(0);
    await audio.selectOption("one");
    await expect(keep).not.toBeChecked();
    await keep.check();
    await audio.selectOption("none");
    await audio.selectOption("one");
    await expect(keep).not.toBeChecked();
    if (camera) await keep.check();
    await reopen(page);
    await expect(frame).toHaveCount(camera ? 1 : 0);
    await expect(page.getByRole("button", { name: /Grammar suggestion|Phrase 1/ })).toHaveCount(0);
    await expect(page.getByText("I have", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Repeated sound or word/ })).toBeVisible();
    await press(page, "Delete");
    await press(page, "Delete practice");
    await expect(page.getByText("No saved practices yet")).toBeVisible();
  });
}

test("editing an answer clears its word-based suggestions before saving", async ({ page }) => {
  await sample(page);
  await press(page, "Edit");
  await page.getByLabel("What you said").fill("Thursday is confirmed.");
  await press(page, "Save changes");
  await expect(page.getByText("I have", { exact: true })).toHaveCount(0);
  await press(page, "Finish");
  await page.getByRole("combobox", { name: "Recordings" }).selectOption("one");
  await page.getByLabel("Transcript").check();
  await reopen(page);
  await expect(page.getByText("Thursday is confirmed.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Repeated sound or word|Grammar suggestion|Phrase 1/ }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Moments to review" }).getByRole("button", { name: /Pause/ }),
  ).toBeVisible();
});

test("all retained answers share one run, preserve their own checkpoints and open from evidence", async ({
  page,
}) => {
  await ready(page);
  await begin(page);
  await page.evaluate(() => sessionStorage.setItem("finalReading", "I I need more time."));
  await reply(page);
  await page.evaluate(() => sessionStorage.setItem("finalReading", "Please confirm by Thursday."));
  await reply(page);
  await hangUp(page);
  await press(page, "Finish");
  await page.getByLabel("Scenario and feedback").check();
  await page.getByLabel("Transcript").check();
  await page.getByRole("combobox", { name: "Recordings" }).selectOption("one");
  const all = page.getByRole("combobox", { name: "Recordings" });
  await expect(all).toHaveValue("one");
  await all.selectOption("all");
  await press(page, "Save");
  await press(page, "Progress");
  const rows = page.locator(".history .list-row");
  await expect(rows).toHaveCount(1);
  await page.context().setOffline(true);
  await rows.click();
  await press(page, "Answers");
  const first = page.getByRole("button", { name: "Answer 1", exact: true });
  const second = page.getByRole("button", { name: "Answer 2", exact: true });
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Please confirm by Thursday.")).toBeVisible();
  const repeat = page.getByRole("button", { name: /Repeated sound or word/ });
  await expect(repeat).toHaveCount(0);
  await press(page, "Feedback");
  await page.getByRole("button", { name: /Go to answer 1/ }).click();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("I I need more time.")).toBeVisible();
  await repeat.click();
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await second.click();
  await expect(repeat).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
  await expect(page.getByText("Please confirm by Thursday.")).toBeVisible();
  await press(page, "Delete");
  await press(page, "Delete practice");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
});

test("a new partner cannot inherit recordings from an earlier run", async ({ page }) => {
  await ready(page);
  await begin(page);
  await reply(page);
  await press(page, "Call settings");
  await page.getByLabel("Voice", { exact: true }).selectOption("gleam");
  await press(page, "Start again");
  await expect(page.getByRole("heading", { name: /Tuesday/ })).toBeVisible();
  await reply(page);
  await hangUp(page);
  await press(page, "Finish");
  await page.getByRole("combobox", { name: "Recordings" }).selectOption("one");
  await expect(page.getByRole("option", { name: /All answers/ })).toHaveCount(0);
});
