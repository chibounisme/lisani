import { expect, test } from "@playwright/test";
import { scenarios } from "../../src/conversation/scenarios";
import { blankCall } from "../../src/records/call";
import { outline } from "../../src/records/summary";
import { appointments } from "../fixtures/appointment";
import { openDesktop, press } from "../support/desktop";
import { stored } from "../support/features";

const summary = {
  exercise: "conversation-personal",
  followUp: false,
  language: "English",
  speechMs: 13_200,
  durationMs: 17_000,
  wpm: 42,
  gaps: 1,
};

test("History reveals kept words, goal, clarity or opening line only on request", async ({
  page,
}) => {
  await appointments(page, "en", 4, (call) => {
    const review = call.review;
    if (!review?.clarity) throw new Error("Missing review");
    if (call.id === "appointment-4") {
      call.decisions["turn-3-clarity-12700-15700"] = { state: "keep" };
      return;
    }
    if (call.id === "appointment-3") {
      const [, request, reply] = call.turns;
      if (!request || !reply) throw new Error("Missing first exchange");
      review.clarity = {
        rating: "yes",
        turnId: request.id,
        quote: request.text,
        evidenceId: reply.id,
        evidenceQuote: reply.text,
        reason: "You named the appointment and asked to change it.",
      };
    } else review.goal = undefined;
    if (call.id === "appointment-1") review.clarity = undefined;
  });
  await press(page, "History");
  const titles = page.locator(".library-description strong");
  const privateTitles = Array<string>(4).fill("Reschedule an appointment");
  await expect(titles).toHaveText(privateTitles);
  const show = page.getByRole("button", { name: "Show excerpts" });
  await expect(show).not.toHaveAttribute("aria-pressed");
  await show.click();
  await expect(titles).toHaveText([
    /the end of the week/,
    /Thursday at ten/,
    /Maybe Friday/,
    /I have an appointment/,
  ]);
  const hide = page.getByRole("button", { name: "Hide excerpts" });
  await expect(hide).toBeFocused();
  await expect(hide).not.toHaveAttribute("aria-pressed");
  await hide.click();
  await expect(show).toBeFocused();
  await expect(titles).toHaveText(privateTitles);
});

test("returning from a saved call restores the filtered row and its scroll position", async ({
  page,
}) => {
  await page.setViewportSize({ width: 675, height: 560 });
  await openDesktop(page);
  const records = Array.from({ length: 17 }, (_, index) => {
    const scenario = index === 0 ? scenarios[1] : scenarios[0];
    const meta = blankCall({ scene: scenario.scene, title: scenario.en });
    meta.createdMs = Date.UTC(2026, 1, index + 1);
    meta.status = "complete";
    meta.durationMs = 8_000;
    return { id: meta.id, meta, summary: outline(meta) };
  });
  await page.evaluate(async (items) => {
    for (const item of items) await window.archiveNative("archive_create", item);
  }, records);
  await press(page, "History");
  const search = page.getByRole("searchbox");
  await search.fill("coffee");
  const rows = page.locator(".library-open");
  await expect(rows).toHaveCount(16);
  const target = rows.last();
  const offset = () => page.locator(".library:visible").evaluate((el) => el.scrollTop);
  await target.scrollIntoViewIfNeeded();
  const before = await offset();
  expect(before).toBeGreaterThan(0);
  await target.press("Enter");
  await press(page, "Back to history");
  await expect(target).toBeFocused();
  await expect(search).toHaveValue("coffee");
  await expect.poll(offset).toBe(before);
});

test("a legacy summary keeps the original privacy choices, rating and deletion flow", async ({
  page,
}) => {
  await openDesktop(page, { legacy: [{ summary }] });
  await press(page, "History");
  await page.locator(".library-open").click();
  const entry = page.getByRole("region", { name: "Saved practice" });
  await expect(entry).toContainText("Only the summary was saved.");
  const info = entry.locator(".practice-info");
  await expect(info.getByText("English")).not.toBeVisible();
  await info.getByText("Practice details").click();
  await expect(info.getByText("English")).toBeVisible();
  await expect(entry.getByRole("button", { name: "Play answer" })).toHaveCount(0);
  await expect(entry.getByText("13.2 s")).toBeVisible();
  await press(page, "Delete");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await press(page, "Cancel");
  await expect(page.getByRole("button", { name: "Delete", exact: true })).toBeFocused();
  await expect(entry.getByText("13.2 s")).toBeVisible();
  await press(page, "Delete");
  await press(page, "Delete practice");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
  await page.reload();
  await press(page, "History");
  await expect(page.getByText("No saved practices yet")).toBeVisible();
});

test("offline notes, transcript and bookmark remain inside the original practice", async ({
  page,
  context,
}) => {
  await openDesktop(page, {
    legacy: [
      { summary, createdMs: 1 },
      {
        summary: { ...summary, clarity: 3 },
        hasAudio: true,
        hasText: true,
        markMs: 3200,
        transcript: "I helped design the new checkout.",
        reflection: "Start with Thursday.",
        createdMs: 2,
      },
    ],
  });
  await context.setOffline(true);
  await press(page, "History");
  await expect(page.getByRole("main")).not.toContainText(/Thursday|checkout/);
  const rows = page.locator(".library-open");
  await rows.first().click();
  await expect(page.getByText("I helped design the new checkout.")).toBeVisible();
  await press(page, "Bookmark at 0:03");
  await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();
  await press(page, "Measurements");
  await expect(page.getByText("Start with Thursday.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Your ratings" })).toContainText("Yes");
  await press(page, "Back to history");
  await rows.last().click();
  await expect(page.getByRole("main")).not.toContainText(/Thursday|checkout|Bookmark/);
  await expect(page.getByRole("region", { name: "Your ratings" })).toHaveCount(0);
  expect(await stored(page, "review_call")).toBeNull();
});

test("search preserves the filter through open and back and clears without losing keyboard focus", async ({
  page,
}) => {
  await openDesktop(page, {
    legacy: [{ summary }, { summary: { ...summary, exercise: "conversation-interview" } }],
  });
  await press(page, "History");
  const search = page.getByRole("searchbox");
  await search.fill("Interview english");
  const row = page.locator(".library-open");
  await expect(row).toHaveCount(1);
  await row.click();
  await page.keyboard.press("Escape");
  await expect(row).toBeFocused();
  await expect(search).toHaveValue("Interview english");
  await search.fill("nothing matches this");
  await expect(page.getByText("No matching practices")).toBeVisible();
  await expect(page.getByRole("button", { name: "Clear history" })).toHaveCount(0);
  await press(page, "Clear search");
  await expect(search).toBeFocused();
  await expect(row).toHaveCount(2);
});

test("older feedback jumps only to available answers and never borrows missing audio", async ({
  page,
}) => {
  const assessment = {
    answers: 5,
    goal: { rating: "yes", reason: "You asked to meet on Thursday.", evidence: [5] },
    clarity: { rating: "partly", reason: "You corrected the time.", evidence: [4] },
    relevance: { rating: "yes", reason: "You responded with a date.", evidence: [3] },
  };
  await openDesktop(page, {
    legacy: [
      {
        summary,
        hasAudio: true,
        hasText: true,
        hasReview: true,
        listener: "Manager",
        selectedNumber: 3,
        answerNumbers: [3, 5],
        transcript: "How about next week?",
        answers: {
          5: {
            transcript: "Thursday morning works.",
            hasAudio: false,
            audioUnavailable: true,
          },
        },
        review: {
          scene: { listener: "Manager", situation: "I want to move the meeting." },
          answerNumber: 3,
          feedback: { text: "Include the time with the date.", assessment },
        },
      },
    ],
  });
  await press(page, "History");
  await page.locator(".library-open").click();
  await expect(page.getByRole("heading", { name: "Manager" })).toBeVisible();
  await expect(page.getByText("Answer 4 · Replay unavailable")).toBeVisible();
  await expect(page.getByRole("button", { name: "Go to answer 4" })).toHaveCount(0);
  await press(page, "Go to answer 5");
  await expect(page.getByRole("button", { name: "Answer 5" })).toBeFocused();
  await expect(page.getByText("Thursday morning works.")).toBeVisible();
  await expect(page.getByText("How about next week?")).toHaveCount(0);
  const play = page.getByRole("button", { name: "Play answer" });
  await expect(play).toHaveCount(0);
  await expect(page.getByText("The audio for this answer is unavailable.")).toBeVisible();
  await press(page, "Answer 3");
  await expect(play).toBeVisible();
  await expect(page.getByText("How about next week?")).toBeVisible();
  await expect(page.getByText("Thursday morning works.")).toHaveCount(0);
  expect(await stored(page, "review_call")).toBeNull();
});
