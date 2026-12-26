import { invoke } from "@tauri-apps/api/core";
import { afterEach, expect, test, vi } from "vitest";
import { Dialogue, type LiveAnswer } from "./dialogue";
import type { Feed } from "./feed";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

function call() {
  vi.useFakeTimers();
  vi.mocked(invoke).mockResolvedValue({ frames: [] });
  const feed = { duration: 0, push: vi.fn(), stop: vi.fn(), evidence: vi.fn(async () => []) };
  const signal = new AbortController().signal;
  let id = 0;
  const results: Awaited<ReturnType<LiveAnswer["result"]>>[] = [];
  const complete = vi.fn(async (answer: LiveAnswer) => {
    results.push(await answer.result(++id, signal));
  });
  const dialogue = new Dialogue(feed as unknown as Feed, () => 1000 + feed.duration, complete);
  const audio = (ms: number, speech = false) => {
    dialogue.push({ audio: "AAA=", frames: [] }, speech);
    feed.duration += ms;
  };
  const fragment = (speaker: "input" | "output", start: number, end: number, delta: string) =>
    dialogue.event({
      type: `session.${speaker}_transcript.delta`,
      start_ms: 1000 + start,
      end_ms: 1000 + end,
      delta,
    });
  audio(1000);
  return { feed, audio, complete, results, fragment, dialogue };
}

test("a brief acknowledgment does not cut off a speaker who continues talking", async () => {
  const { feed, audio, complete, results, fragment, dialogue } = call();
  fragment("input", 100, 950, "I was hoping");
  fragment("output", 1000, 1200, "Mm-hmm.");
  await vi.advanceTimersByTimeAsync(300);
  audio(500);
  fragment("input", 1100, 1500, " to move it to Thursday.");
  await vi.advanceTimersByTimeAsync(1800);
  expect(feed.push).toHaveBeenCalledTimes(2);
  expect(feed.stop).not.toHaveBeenCalled();
  expect(complete).not.toHaveBeenCalled();
  audio(1000);
  fragment("output", 2500, 2700, "What time?");
  await vi.advanceTimersByTimeAsync(1500);
  expect(results).toEqual([
    {
      text: "What time?",
      segments: [{ text: "I was hoping to move it to Thursday.", startMs: 100, endMs: 1500 }],
      frames: [],
    },
  ]);
  dialogue.stop();
  expect(feed.stop).toHaveBeenCalledOnce();
});

test("subsequent words and late transcripts stay with the right recording", async () => {
  const { feed, audio, complete, results, fragment, dialogue } = call();
  fragment("input", 100, 650, "On");
  fragment("output", 1000, 1400, "What");
  await vi.advanceTimersByTimeAsync(450);
  audio(500);
  fragment("input", 650, 920, " Thursday.");
  fragment("output", 1400, 1600, " time?");
  audio(500);
  fragment("input", 1450, 1950, "Ten.");
  await vi.advanceTimersByTimeAsync(400);
  fragment("output", 2000, 2300, "Perfect.");
  audio(500);
  await vi.advanceTimersByTimeAsync(2000);
  expect(feed.stop).not.toHaveBeenCalled();
  expect(complete.mock.calls.map(([answer]) => answer.throughMs)).toEqual([1000, 2000]);
  expect(results.map((r) => r.text)).toEqual(["What time?", "Perfect."]);
  expect(results.flatMap((r) => r.segments)).toEqual([
    { text: "On Thursday.", startMs: 100, endMs: 920 },
    { text: "Ten.", startMs: 450, endMs: 950 },
  ]);
  expect(vi.mocked(invoke).mock.calls).toEqual([
    ["live_media", { id: 1 }],
    ["live_media", { id: 2 }],
  ]);
  dialogue.stop();
});

test("late words preceding a reply are not mistaken for an interruption", async () => {
  const { results, fragment } = call();
  fragment("output", 1000, 1200, "Sure.");
  fragment("input", 100, 950, "Thursday?");
  await vi.advanceTimersByTimeAsync(1500);
  expect(results[0]?.segments).toEqual([{ text: "Thursday?", startMs: 100, endMs: 950 }]);
});

test("an acknowledgment timestamped inside a longer phrase cannot end it", async () => {
  const { audio, complete, fragment, results } = call();
  audio(500);
  fragment("input", 100, 1450, "I would like to change");
  fragment("output", 900, 1100, "Sure.");
  await vi.advanceTimersByTimeAsync(700);
  expect(complete).not.toHaveBeenCalled();
  audio(800);
  fragment("input", 1500, 2100, " the date.");
  fragment("output", 2200, 2400, "Which day?");
  await vi.advanceTimersByTimeAsync(1500);
  expect(results[0]?.segments[0]?.text).toBe("I would like to change the date.");
});

test("a late input ending just inside the reply stays in the review", async () => {
  const { fragment, results } = call();
  fragment("output", 980, 1420, "Okay.");
  fragment("input", 200, 1000, "Thursday.");
  await vi.advanceTimersByTimeAsync(1500);
  expect(results[0]?.segments[0]?.text).toBe("Thursday.");
});

test("silence cannot create an answer but audible speech does not require a transcript", async () => {
  const { audio, complete, results, fragment } = call();
  fragment("output", 1000, 1400, "Are you there?");
  await vi.advanceTimersByTimeAsync(1500);
  expect(complete).not.toHaveBeenCalled();
  audio(2500, true);
  fragment("output", 3500, 4000, "Okay.");
  await vi.advanceTimersByTimeAsync(1500);
  expect(results).toEqual([{ text: "Okay.", segments: [], frames: [] }]);
});

test("mute cancels an unconfirmed boundary and ignores late callbacks", async () => {
  const { dialogue, audio, complete, fragment, feed } = call();
  fragment("input", 100, 950, "Hello");
  fragment("output", 1050, 1200, "Hello");
  dialogue.stop();
  audio(500);
  fragment("output", 1200, 1600, " again.");
  await vi.advanceTimersByTimeAsync(2000);
  expect(feed.push).toHaveBeenCalledOnce();
  expect(complete).not.toHaveBeenCalled();
  expect(invoke).not.toHaveBeenCalled();
});
