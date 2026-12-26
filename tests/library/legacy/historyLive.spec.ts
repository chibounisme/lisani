import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { openDesktop, press } from "../../support/desktop";
import { enlargeText, stored } from "../../support/features";

const summary = {
  exercise: "conversation-personal",
  durationMs: 17_000,
  speechMs: 13_200,
  gaps: 1,
  wpm: null,
};
const transcript = "I I has a meeting on Thursday.";
const phrases = [{ text: transcript, startMs: 0, endMs: 5600 }];
const frames = [{ atMs: 0, jpeg: readFileSync("src-tauri/src/camera/gray.jpg", "base64") }];
const moments = [
  { kind: "grammar", startMs: 0, endMs: 3000, original: "I has", suggestion: "I have" },
  { kind: "repetition", startMs: 20, endMs: 1500, status: "confirmed" },
  { kind: "restart", startMs: 3400, endMs: 5000, status: "dismissed" },
];

test("an offline legacy replay retains decisions and the suggestion anchored to the saved words", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 580 });
  await openDesktop(page, {
    legacy: [{ summary, hasAudio: true, hasText: true, phrases, transcript, moments }],
  });
  await enlargeText(page);
  await press(page, "History");
  await page.context().setOffline(true);
  await page.locator(".library-open").click();
  await expect(page.getByText("I have", { exact: true })).toBeVisible();
  await expect(
    page.locator(".checkpoint").filter({ hasText: "Repeated sound or word" }),
  ).toContainText("Confirmed");
  await expect(page.getByText("Possible restart")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Phrase 1/ })).toBeVisible();
  await page.getByRole("button", { name: /Grammar suggestion/ }).click();
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  expect(await stored(page, "review_call")).toBeNull();
  expect(await page.locator(".saved").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(
    true,
  );
});

for (const camera of [false, true]) {
  test(`legacy replay keeps the selected recording ${camera ? "with" : "without"} its camera and never invents a transcript`, async ({
    page,
  }) => {
    await openDesktop(page, {
      legacy: [
        { summary, hasAudio: true, frames: camera ? frames : [], moments: moments.slice(1) },
      ],
    });
    await press(page, "History");
    await page.locator(".library-open").click();
    await expect(page.getByRole("button", { name: "Play answer" })).toBeVisible();
    await expect(page.getByRole("img", { name: "Frame from your answer" })).toHaveCount(
      camera ? 1 : 0,
    );
    await expect(page.getByRole("button", { name: /Grammar suggestion|Phrase 1/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Repeated sound or word/ })).toBeVisible();
    await press(page, "Delete");
    await press(page, "Delete practice");
    await expect(page.getByText("No saved practices yet")).toBeVisible();
  });
}

test("one run switches between an audio-only answer, an unavailable clip and a healthy camera answer", async ({
  page,
}) => {
  const one = { hasAudio: true, transcript: "Please confirm by Thursday." };
  const two = { hasAudio: false, audioUnavailable: true, transcript: "I need more time." };
  const three = { hasAudio: true, transcript, phrases, moments, frames };
  await openDesktop(page, {
    legacy: [
      {
        ...one,
        summary,
        hasText: true,
        selectedNumber: 4,
        answerNumbers: [4, 5, 6],
        answers: { 4: one, 5: two, 6: three },
      },
    ],
  });
  await press(page, "History");
  const rows = page.locator(".library-open");
  await expect(rows).toHaveCount(1);
  await rows.click();
  const frame = page.getByRole("img", { name: "Frame from your answer" });
  const play = page.getByRole("button", { name: "Play answer" });
  await expect(page.getByText(one.transcript)).toBeVisible();
  await expect(play).toBeVisible();
  await expect(frame).toHaveCount(0);
  await press(page, "Answer 5");
  await expect(page.getByText(two.transcript)).toBeVisible();
  await expect(page.getByText("The audio for this answer is unavailable.")).toBeVisible();
  await expect(play).toHaveCount(0);
  await press(page, "Answer 6");
  await expect(page.getByText(transcript)).toBeVisible();
  await expect(frame).toBeVisible();
  await page.getByRole("button", { name: /Repeated sound or word/ }).click();
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await press(page, "Answer 4");
  await expect(play).toBeVisible();
  await expect(page.getByText(one.transcript)).toBeVisible();
  await expect(frame).toHaveCount(0);
  await expect(page.getByText("I have", { exact: true })).toHaveCount(0);
  await press(page, "Delete");
  await press(page, "Delete practice");
  await expect(rows).toHaveCount(0);
});
