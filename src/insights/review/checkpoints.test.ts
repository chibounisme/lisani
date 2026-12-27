import { invoke } from "@tauri-apps/api/core";
import { afterEach, expect, it, vi } from "vitest";
import { conversation } from "../../../tests/fixtures/conversation";
import { deferred } from "../../../tests/support/deferred";
import { cached, drainWrites, remember, update } from "../../records/archive";
import { astra, type Call, type Range } from "../../records/call";
import { recover } from "../../records/recovery";
import { outline } from "../../records/summary";
import { correct } from "./corrections";
import { requestScope } from "./requests";
import { analyze, cancelReview } from "./run";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
afterEach(() => vi.resetAllMocks());
const options = { model: astra, language: "en", video: false, revision: 1 } as const;
const full = 1_204_000;

type Hooks = {
  duration?: number;
  save?: (call: Call) => Promise<void>;
  last?: () => Promise<number>;
};

function start({ duration = full, save, last }: Hooks = {}) {
  const call = conversation();
  call.durationMs = duration;
  call.ranges.you = [[0, duration]];
  call.review = undefined;
  remember(call);
  const writes: Call[] = [];
  const requests: Range[] = [];
  vi.mocked(invoke).mockImplementation(async (command, args) => {
    if (command === "archive_update") {
      const snapshot = Reflect.get(args as object, "meta");
      await save?.(snapshot);
      writes.push(snapshot);
    }
    if (command !== "review_call") return;
    const { startMs, endMs, complete } = Reflect.get(args as object, "request");
    requests.push([startMs, endMs]);
    const missing = complete && last ? await last() : 0;
    return {
      language: "English",
      complete: complete && !missing,
      findings: [],
      videoFrames: [],
      audioRanges: [[startMs, endMs - missing]],
      goal: {
        rating: "yes",
        turnId: "second",
        quote: "Friday morning",
        reason: "You gave a day and time.",
      },
    };
  });
  return { id: call.id, writes, requests, task: analyze(call.id, options) };
}

it.each([17000, full])("stores the last result atomically for a %i ms call", async (duration) => {
  const { task, writes } = start({ duration });
  await task;
  const processed = writes.filter((c) => c.review?.checked.length);
  const pending = processed.filter((c) => c.review?.state === "pending");
  expect(pending.map((c) => c.review?.checked)).toEqual(
    duration === full ? [[[0, 600_000]], [[0, 1_200_000]]] : [],
  );
  const saved = writes.at(-1);
  if (!saved) throw new Error("Missing review");
  expect(outline(recover(saved)).goal).toBe("yes");
});

it("only retries the missing audio when the last response is incomplete", async () => {
  const last = vi.fn().mockResolvedValueOnce(400).mockResolvedValue(0);
  const { id, task, writes, requests } = start({ last });
  await task;
  const checkpoint = writes.at(-1);
  if (!checkpoint) throw new Error("Missing checkpoint");
  const saved = recover(checkpoint);
  expect(saved.review).toMatchObject({
    state: "partial",
    audioMissing: [[full - 400, full]],
    issue: "media",
  });
  expect(outline(saved).goal).toBeUndefined();
  remember(saved);
  await analyze(id, options);
  expect(requests.slice(3)).toEqual([[full - 400, full]]);
  expect(cached(id)?.review?.state).toBe("complete");
});

it("a failed final save keeps the earlier checkpoints available for resuming", async () => {
  let fullDisk = true;
  const { id, task, writes, requests } = start({
    async save(call) {
      if (fullDisk && call.review?.state === "complete") throw new Error("Disk full");
    },
  });
  await task;
  await drainWrites();
  const snapshot = writes.at(-1);
  if (!snapshot) throw new Error("Missing checkpoint");
  const saved = recover(snapshot);
  expect(saved.review).toMatchObject({ issue: "save", checked: [[0, 1_200_000]] });
  expect(requestScope(saved, options)).toBe("resume");
  expect(outline(saved).goal).toBeUndefined();
  remember(saved);
  fullDisk = false;
  await analyze(id, options);
  expect(requests.slice(3)).toEqual([[1_200_000, full]]);
  expect(cached(id)?.review?.state).toBe("complete");
});

it("cancelling the final request keeps the previous checkpoint despite a late result", async () => {
  const pending = deferred<void>();
  const release = deferred<number>();
  const { id, task, writes } = start({
    last() {
      pending.resolve();
      return release.promise;
    },
  });
  await pending.promise;
  await cancelReview(id);
  release.resolve(0);
  await task;
  await drainWrites();
  expect(writes.at(-1)?.review).toMatchObject({
    checked: [[0, 1_200_000]],
    missing: [[1_200_000, full]],
    state: "cancelled",
  });
});

it("a delayed final write failure cannot replace a newer transcript correction", async () => {
  const pending = deferred<void>();
  const release = deferred<void>();
  const { id, task, writes } = start({
    async save(call) {
      if (call.review?.state !== "complete") return;
      pending.resolve();
      await release.promise;
      throw new Error("Disk full");
    },
  });
  await pending.promise;
  const turn = cached(id)?.turns[3];
  if (!turn) throw new Error("Missing answer");
  const change = correct(id, turn, "Friday afternoon.");
  release.resolve();
  await Promise.all([task, change]);
  const saved = writes.at(-1);
  expect(saved?.turns[3]?.text).toBe("Friday afternoon.");
  expect(saved?.review?.state).toBe("stale");
  expect(saved?.review?.goal).toBeUndefined();
});

it("keeps a final result saved with a newer note after the first write fails", async () => {
  const pending = deferred<void>();
  const release = deferred<void>();
  const { id, task, writes } = start({
    async save(call) {
      if (call.review?.state !== "complete" || call.reflection === "New note") return;
      pending.resolve();
      await release.promise;
      throw new Error("Storage unavailable");
    },
  });
  await pending.promise;
  const change = update(id, { reflection: "New note" });
  release.resolve();
  await Promise.all([task, change]);
  await drainWrites();
  expect(writes.at(-1)?.reflection).toBe("New note");
  expect(writes.at(-1)?.review?.state).toBe("complete");
  expect(cached(id)?.review?.goal?.rating).toBe("yes");
});

it("stops before the next request when storage fails between windows", async () => {
  let fullDisk = true;
  const { id, task, requests } = start({
    async save(call) {
      if (fullDisk && call.review?.checked.length) throw new Error("Disk full");
    },
  });
  await task;
  await expect(drainWrites()).rejects.toThrow();
  expect(requests).toEqual([[0, 600_000]]);
  fullDisk = false;
  await update(id, { reflection: "Try again" });
  await drainWrites();
  await analyze(id, options);
  expect(requests.slice(1)).toEqual([
    [600_000, 1_200_000],
    [1_200_000, full],
  ]);
  expect(cached(id)?.review?.state).toBe("complete");
});
