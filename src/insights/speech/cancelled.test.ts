import { invoke } from "@tauri-apps/api/core";
import { afterEach, expect, it, vi } from "vitest";
import { conversation } from "../../../tests/fixtures/conversation";
import { deferred } from "../../../tests/support/deferred";
import { cached, remember, update } from "../../records/archive";
import { astra } from "../../records/call";
import { recover } from "../../records/recovery";
import { outline } from "../../records/summary";
import { correct } from "../review/corrections";
import { analyze, cancelReview, cancelReviewsUsing, completeCall, discard } from "../review/run";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
afterEach(() => vi.resetAllMocks());
const options = { model: astra, language: "en", video: false, revision: 1 } as const;
const commands = () => vi.mocked(invoke).mock.calls.map(([command]) => command);

function measuring() {
  const call = conversation();
  const readings = call.measured;
  call.review = undefined;
  call.measured = [];
  const waiting = deferred<void>();
  const finish = deferred<void>();
  let held = false;
  vi.mocked(invoke).mockImplementation(async (command, args) => {
    if (command === "review_call")
      return {
        language: "English",
        complete: true,
        findings: [],
        videoFrames: [],
        audioRanges: call.ranges.you,
      };
    if (command !== "measure_span") return;
    const start = Reflect.get(args as object, "startMs");
    const sample = readings.find((m) => m.startMs === start);
    if (start === 9000 && !held) {
      held = true;
      waiting.resolve();
      await finish.promise;
    }
    return sample?.delivery;
  });
  const task = completeCall(call, options);
  return { id: call.id, waiting: waiting.promise, finish: finish.resolve, task, readings };
}

it.each(["immediately", "during the last measurement", "when access is revoked"])(
  "stopping review %s keeps every local sample without any upload",
  async (when) => {
    const { id, waiting, finish, task, readings } = measuring();
    if (when !== "immediately") await waiting;
    if (when === "when access is revoked") expect(cancelReviewsUsing("audio")).toBe(true);
    else await cancelReview(id);
    await update(id, { reflection: "Keep my note" });
    finish();
    await task;
    expect(commands()).not.toContain("review_call");
    const saved = cached(id);
    if (!saved) throw new Error("Missing call");
    for (const sample of [saved, recover(saved)]) {
      expect(sample.review?.state).toBe("cancelled");
      expect(sample.reflection).toBe("Keep my note");
      expect(sample.measured).toEqual(readings);
      expect(outline(sample).delivery).toMatchObject({ pauses: 1, atMs: 11400, speechMs: 8400 });
    }
  },
);

it("a retry can finish before the cancelled attempt returns", async () => {
  const { id, waiting, finish, task } = measuring();
  await waiting;
  await cancelReview(id);
  await analyze(id, options);
  expect(cached(id)?.review?.state).toBe("complete");
  const afterRetry = commands();
  finish();
  await task;
  expect(commands()).toEqual(afterRetry);
  expect(commands().filter((name) => name === "review_call")).toHaveLength(1);
});

it("keeps measurements across a correction without bringing back a repetition", async () => {
  const { id, waiting, finish, task, readings } = measuring();
  await waiting;
  const turn = cached(id)?.turns[1];
  if (!turn) throw new Error("Missing turn");
  await correct(id, turn, "I have a meeting on Wednesday.");
  finish();
  await task;
  expect(commands()).not.toContain("review_call");
  const call = cached(id);
  expect(call?.turns[1]?.text).toBe("I have a meeting on Wednesday.");
  expect(call?.moments.some((m) => m.kind === "repeat")).toBe(false);
  expect(call?.review?.state).toBe("stale");
  expect(call?.measured).toEqual(readings);
});

it("a new recording cannot inherit pending measurements", async () => {
  const { id, waiting, finish, task } = measuring();
  await waiting;
  const call = cached(id);
  if (!call) throw new Error("Missing call");
  const replacement = { ...call, review: undefined, createdMs: call.createdMs + 10 };
  remember(replacement);
  finish();
  await task;
  expect(commands()).not.toContain("review_call");
  expect(cached(id)).toEqual(replacement);
});

it("discard stops outstanding local work too", async () => {
  const { id, waiting, finish, task } = measuring();
  await waiting;
  await cancelReview(id);
  await discard(id);
  finish();
  await task;
  expect(commands().at(-1)).toBe("archive_remove");
  expect(cached(id)).toBeUndefined();
});
