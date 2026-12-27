import { invoke } from "@tauri-apps/api/core";
import { afterEach, expect, it, vi } from "vitest";
import { deferred } from "../../../tests/support/deferred";
import { cached, remember } from "../../records/archive";
import { astra, blankCall, type Call, luna, type ReviewResult } from "../../records/call";
import { analyze, cancelReview, cancelReviewsUsing, discard } from "./run";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const options = { model: astra, language: "ar", video: true, revision: 4 } as const;
const verdict = {
  rating: "yes",
  turnId: "a",
  quote: "Je peux venir.",
  evidenceId: "b",
  evidenceQuote: "D'accord",
  reason: "اتفقتما على الموعد.",
} as const;
const result: ReviewResult = {
  complete: true,
  audioRanges: [[0, 1_204_000]],
  language: "French",
  goal: verdict,
  clarity: verdict,
  relevance: verdict,
  videoFrames: [],
  findings: [],
};
function example() {
  const call: Call = {
    ...blankCall({ title: "Check", scene: { listener: "Host", situation: "Plan a visit" } }),
    durationMs: 1_204_000,
    status: "complete",
    reviewVideo: true,
    video: true,
    reflection: "Private",
    turns: [
      {
        speaker: "you",
        id: "a",
        text: "Je peux venir.",
        original: "Old",
        startMs: 500,
        endMs: 900,
      },
      { speaker: "partner", id: "b", text: "D'accord", startMs: 910, endMs: 1700 },
    ],
    ranges: { you: [[0, 1_204_000]], partner: [[901, 1800]], camera: [[0, 3000]] },
  };
  remember(call);
  return call;
}
const requests = () =>
  vi
    .mocked(invoke)
    .mock.calls.filter(([name]) => name === "review_call")
    .map(([, args]) => Reflect.get(args as object, "request"));
afterEach(() => vi.resetAllMocks());

it("revoking audio stops the active request and later windows, keeping the checked part", async () => {
  const call = example();
  const second = deferred<void>();
  const pending = deferred<ReviewResult>();
  vi.mocked(invoke).mockImplementation(async (name, args) => {
    if (name !== "review_call") return;
    if (Reflect.get(args as object, "request").startMs === 0) return result;
    second.resolve();
    return pending.promise;
  });
  const done = analyze(call.id, options);
  await second.promise;
  expect(cancelReviewsUsing("audio")).toBe(true);
  pending.resolve(result);
  await done;
  expect(requests()).toHaveLength(2);
  expect(invoke).toHaveBeenCalledWith("cancel_review", { jobId: requests()[1].jobId });
  expect(cached(call.id)?.review).toMatchObject({
    state: "cancelled",
    checked: [[0, 600_000]],
    missing: [[600_000, 1_204_000]],
  });
});

it("sends both sides and only eligible media, retries only missing windows", async () => {
  const call = example();
  let broken = true;
  vi.mocked(invoke).mockImplementation(async (name, args) => {
    if (name === "review_call") {
      if (Reflect.get(args as object, "request").startMs === 600_000 && broken) throw "failed";
      return result;
    }
  });
  await analyze(call.id, options);
  expect(requests().map((r) => [r.startMs, r.endMs, r.video, r.complete])).toEqual([
    [0, 600_000, true, false],
    [600_000, 1_200_000, false, false],
    [1_200_000, 1_204_000, false, false],
  ]);
  expect(
    requests().every((r) => r.turns.length === 2 && r.language === "ar" && r.model === astra),
  ).toBe(true);
  expect(JSON.stringify(requests())).not.toMatch(/Old|Private|reflection|original|decisions/);
  expect(cached(call.id)?.review).toMatchObject({
    state: "partial",
    missing: [[600_000, 1_200_000]],
  });
  expect(cached(call.id)?.review?.goal).toBeUndefined();
  broken = false;
  await analyze(call.id, options);
  expect(requests().length).toBe(4);
  expect(requests().at(-1)).toMatchObject({ startMs: 600_000, complete: true });
  expect(cached(call.id)?.review).toMatchObject({ state: "complete", goal: verdict, missing: [] });
});

it("a text-only review is one request even for a long exchange", async () => {
  vi.mocked(invoke).mockImplementation(async (name) =>
    name === "review_call" ? result : undefined,
  );
  const call = example();
  await analyze(call.id, { ...options, model: luna });
  expect(requests()).toHaveLength(1);
  expect(requests()[0]).toMatchObject({ model: luna, video: false, endMs: call.durationMs });
});

it("never concludes a partial conversation, even if the service returned ratings", async () => {
  vi.mocked(invoke).mockImplementation(async (name) =>
    name === "review_call" ? result : undefined,
  );
  const call = example();
  remember({ ...call, status: "partial" });
  await analyze(call.id, options);
  expect(cached(call.id)?.review?.state).toBe("partial");
  expect(cached(call.id)?.review?.goal).toBeUndefined();
  expect(requests().every((r) => !r.complete)).toBe(true);
});

it("cannot save late results after cancellation, correction or deletion", async () => {
  for (const action of [cancelReview, discard]) {
    const pending = deferred<ReviewResult>();
    const started = deferred<void>();
    vi.mocked(invoke).mockImplementation(async (name) => {
      if (name === "review_call") {
        started.resolve();
        return pending.promise;
      }
    });
    const call = example();
    const done = analyze(call.id, options);
    await started.promise;
    await action(call.id);
    pending.resolve(result);
    await done;
    if (action === cancelReview) expect(cached(call.id)?.review?.state).toBe("cancelled");
    else expect(cached(call.id)).toBeUndefined();
    expect(invoke).toHaveBeenCalledWith("cancel_review", { jobId: expect.any(String) });
  }
});

it("does not rebill a completed window for a missing piece of the recording", async () => {
  const call = example();
  const gap = {
    ...result,
    complete: false,
    audioRanges: [
      [0, 350],
      [590, 1_204_000],
    ],
  };
  vi.mocked(invoke).mockImplementation(async (name) => (name === "review_call" ? gap : undefined));
  await analyze(call.id, options);
  expect(cached(call.id)?.review).toMatchObject({
    state: "partial",
    missing: [],
    audioMissing: [[350, 590]],
  });
  vi.mocked(invoke).mockImplementation(async (name) =>
    name === "review_call" ? result : undefined,
  );
  await analyze(call.id, options);
  expect(requests()).toHaveLength(4);
  expect(requests().at(-1)).toMatchObject({ startMs: 350, endMs: 590, complete: true });
  expect(cached(call.id)?.review).toMatchObject({
    state: "complete",
    goal: verdict,
    audioMissing: [],
    audioRanges: [[0, call.durationMs]],
  });
});

it("skips a fully muted interval while still delivering both transcripts", async () => {
  const call = example();
  remember({ ...call, measures: [{ kind: "mute", startMs: 600_000, endMs: 1_200_000 }] });
  vi.mocked(invoke).mockImplementation(async (name) =>
    name === "review_call" ? result : undefined,
  );
  await analyze(call.id, options);
  expect(requests().map((r) => [r.startMs, r.complete])).toEqual([
    [0, false],
    [1_200_000, true],
  ]);
  expect(requests()[1].turns).toHaveLength(2);
  expect(cached(call.id)?.review).toMatchObject({
    state: "complete",
    audioRanges: [
      [0, 600_000],
      [1_200_000, 1_204_000],
    ],
  });
});

it("withholds whole-session claims if the only unexamined interval lacks any recording", async () => {
  const call = example();
  remember({
    ...call,
    ranges: {
      ...call.ranges,
      you: [
        [0, 600_000],
        [1_200_000, 1_204_000],
      ],
    },
  });
  vi.mocked(invoke).mockImplementation(async (name) =>
    name === "review_call" ? result : undefined,
  );
  await analyze(call.id, options);
  expect(cached(call.id)?.review).toMatchObject({
    state: "partial",
    missing: [[600_000, 1_200_000]],
  });
  await analyze(call.id, options);
  expect(requests()).toHaveLength(2);
  expect(cached(call.id)?.review?.goal).toBeUndefined();
});

it("keeps mixed-language calls out of single-language trends, respecting a private correction", async () => {
  for (const edited of [false, true]) {
    const call = example();
    remember({ ...call, languageEdited: edited, language: edited ? "Tunisian Arabic" : "Unknown" });
    vi.mocked(invoke).mockImplementation(async (name, args) => {
      if (name !== "review_call") return;
      const language =
        Reflect.get(args as object, "request").startMs === 600_000 ? "Arabic" : "French";
      return { ...result, language };
    });
    await analyze(call.id, options);
    expect(cached(call.id)?.language).toBe(edited ? "Tunisian Arabic" : "Mixed");
  }
});
