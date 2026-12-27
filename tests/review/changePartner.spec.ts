import { expect, type Page, test } from "@playwright/test";
import { blankCall, type Call } from "../../src/records/call";
import { outline } from "../../src/records/summary";
import { begin, hangUp, ready, reply } from "../support/conversation";
import { press } from "../support/desktop";
import { stored } from "../support/features";

test("old voice preferences are ignored across calls and Settings keeps the scenario", async ({
  page,
}) => {
  await ready(page, { openaiVoice: "gleam" });
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null").voice).toBe("marin");
  const scene = await stored(page, "sceneShared");
  await hangUp(page);
  await press(page, "Settings");
  await expect(page.getByRole("combobox", { name: "Voice", exact: true })).toHaveCount(0);
  await press(page, "Practice");
  await expect(page.getByRole("radio", { name: "Ask your manager for more time" })).toBeChecked();
  expect(await stored(page, "conversationEnds")).toBe("1");
  expect(await stored(page, "conversationStarts")).toBe("1");
  expect(await stored(page, "micStarts")).toBe("1");
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  expect(await stored(page, "micStarts")).toBe("2");
  expect(await stored(page, "conversationStarts")).toBe("2");
  expect(await stored(page, "sceneShared")).toBe(scene);
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null").voice).toBe("marin");
});

test("calls have a single temporary microphone picker and no settings panel", async ({ page }) => {
  await ready(page);
  await press(page, "Settings");
  const defaultInput = page.getByRole("combobox", { name: "Default microphone" });
  await defaultInput.selectOption("internal");
  await press(page, "Practice");
  await begin(page);
  await expect(page.getByRole("meter")).toBeVisible();
  await expect(page.getByRole("button", { name: "Call settings" })).toHaveCount(0);
  await expect(page.getByRole("combobox")).toHaveCount(1);
  const input = page.getByRole("combobox", { name: "Microphone", exact: true });
  await expect(input).toHaveValue("internal");
  await input.selectOption("usb");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeEnabled();
  await expect(page.getByRole("meter")).toHaveCount(0);
  expect(await stored(page, "micStarts")).toBe("1");
  await reply(page);
  await expect(input).toHaveValue("usb");
  expect(await stored(page, "conversationStarts")).toBe("1");
  const settings = await page.evaluate(() => localStorage.getItem("lisani.preferences.v1"));
  expect(JSON.parse(settings ?? "{}").device).toBe("internal");
});

test("Luna reviews the transcript after Marin leaves and reports a separate price", async ({
  page,
}) => {
  await ready(page);
  await press(page, "Settings");
  await page.getByRole("combobox", { name: "Review model" }).selectOption("gpt-6-luna");
  await press(page, "Practice");
  const text = "موعد الخميس works. Please confirm time.";
  await page.evaluate((value) => sessionStorage.setItem("finalReading", value), text);
  await begin(page);
  await reply(page);
  expect(await stored(page, "review_call")).toBeNull();
  expect(JSON.parse((await stored(page, "conversationSetup")) ?? "null")).toMatchObject({
    model: "gpt-live-1.2",
    voice: "marin",
  });
  await hangUp(page);
  await expect.poll(() => stored(page, "reviewState")).toBe("done");
  expect(await stored(page, "conversationEnds")).toBe("1");
  const req = JSON.parse((await stored(page, "reviewRequest")) ?? "null");
  expect(req).toMatchObject({ video: false, confirmed: true, model: "gpt-6-luna", language: "en" });
  expect(req).not.toHaveProperty("audio");
  expect(req.turns).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ speaker: "you", text }),
      expect.objectContaining({ speaker: "partner" }),
    ]),
  );
  await press(page, "Usage");
  await expect(page.locator(".usage-spend dd")).toHaveText("$0.05057");
  await page.getByRole("combobox", { name: "Filter by model" }).selectOption("gpt-6-luna");
  await expect(page.locator(".usage-summary dd")).toHaveText(["$0.00057", "1", "3,700"]);
  expect(await stored(page, "conversationStarts")).toBe("1");
});

async function longCall(page: Page, failure: string) {
  await ready(page);
  const times = [0, 600_000, 1_200_000];
  const call: Call = {
    ...blankCall({
      scene: { listener: "Sam", situation: "Confirm a visit" },
      title: "A long call",
    }),
    status: "complete",
    durationMs: 1_201_000,
    usageId: 42,
    reflection: "Private notes",
    turns: times.flatMap((startMs, i) => [
      { id: `p${i}`, speaker: "partner", text: "Tomorrow?", startMs, endMs: startMs + 100 },
      {
        id: `u${i}`,
        speaker: "you",
        text: "Tomorrow works.",
        original: "Earlier version",
        startMs: startMs + 150,
        endMs: startMs + 1000,
      },
    ]),
    measures: times.map((startMs) => ({
      kind: "speech",
      startMs: startMs + 150,
      endMs: startMs + 1000,
    })),
    ranges: {
      you: times.map((t) => [t + 150, t + 1000]),
      partner: times.map((t) => [t, t + 100]),
      camera: [],
    },
  };
  await page.evaluate(
    async ({ meta, summary, failure }) => {
      const { id } = meta;
      await window.archive("archive_create", { id, meta, summary });
      const chunks = (["you", "partner"] as const).flatMap((track) =>
        meta.ranges[track].map(([atMs, through]) => {
          const durationMs = through - atMs;
          return { track, atMs, durationMs, data: btoa("\u0000\u0001".repeat(durationMs * 16)) };
        }),
      );
      await window.archive("archive_append", { id, chunks });
      const live = {
        id: 42,
        sessionId: 42,
        model: "gpt-live-1.2",
        kind: "live",
        durationMs: 2550,
        activeMs: 1_201_000,
        videoMs: 0,
        answers: 0,
        createdMs: meta.createdMs,
        tokens: null,
        costUsd: 0.42,
      };
      localStorage.setItem("usage", JSON.stringify([live]));
      sessionStorage.setItem(failure, "600000");
    },
    { meta: call, summary: outline(call), failure },
  );
  const open = async () => {
    await press(page, "History");
    await page.getByRole("listitem").getByRole("button").first().click();
  };
  await open();
  await press(page, "Call details");
  await press(page, "Request review");
  return { id: call.id, open };
}

for (const [issue, message] of Object.entries({
  quota: "Check billing",
  unsupported: "doesn’t support the requested review",
  limit: "size or rate limit",
  stale: "The saved call changed.",
  auth: "Reconnect your OpenAI key",
})) {
  test(`a permanent ${issue} error stops paid review windows and keeps checked intervals`, async ({
    page,
  }) => {
    const { id } = await longCall(page, `review_${issue}`);
    await expect(page.locator(".review-access [role=status]")).toHaveText("Partial review");
    await press(page, "Call details");
    await expect(page.getByRole("dialog")).toContainText(message);
    const call = await page.evaluate(
      async (id) => (await window.archiveNative("archive_open", { id })) as Call,
      id,
    );
    expect(call.review).toMatchObject({
      state: "partial",
      issue,
      checked: [[0, 600000]],
      missing: [[600000, 1201000]],
      audioRanges: [[150, 1000]],
    });
    expect(call.review?.goal).toBeUndefined();
    expect(await stored(page, "review_call")).toBe("2");
    expect(await stored(page, "conversationStarts")).toBeNull();
  });
}

test("retrying the missing ten minutes after reload bills only that window and refreshes Usage", async ({
  page,
}) => {
  const { open } = await longCall(page, "reviewFailure");
  await expect(page.locator(".review-access [role=status]")).toHaveText("Partial review");
  await press(page, "Call details");
  await expect(page.getByRole("dialog")).toContainText("10:00.0 – 20:00.0");
  await expect(page.getByRole("dialog")).not.toContainText("You made your request clear.");
  await page.evaluate(() => {
    sessionStorage.removeItem("reviewFailure");
    sessionStorage.setItem("reviewDelay", "600000");
  });
  await page.reload();
  await open();
  await expect(page.locator(".review-access [role=status]")).toHaveText("Partial review");
  await press(page, "Call details");
  await press(page, "Retry review");
  await expect.poll(() => stored(page, "reviewState")).toBe("waiting");
  const log = await stored(page, "reviewRequests");
  expect(log).not.toMatch(/Private notes|Earlier version/);
  const calls = JSON.parse(log ?? "[]") as { startMs: number; complete: boolean }[];
  expect(calls.map((c) => c.startMs)).toEqual([0, 600000, 1200000, 600000]);
  expect(calls.map((c) => c.complete)).toEqual([false, false, false, true]);
  await press(page, "Usage");
  const total = page.locator(".usage-spend dd");
  await expect(total).toHaveText("$0.5112 (partial)");
  await page.evaluate(() => window.dispatchEvent(new Event("review-continue")));
  await expect(total).toHaveText("$0.5568 (partial)");
  await expect(page.locator(".usage-sessions h2 span")).toHaveText("1");
  await page.getByLabel("Filter by model").selectOption("gpt-6.3-astra");
  await expect(page.locator(".usage-summary dd")).toHaveText([
    "$0.1368 (partial)",
    "4",
    "11,100 (partial)",
  ]);
  expect(await stored(page, "conversationStarts")).toBeNull();
  expect(await stored(page, "micStarts")).toBeNull();
});
