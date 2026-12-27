import { invoke } from "@tauri-apps/api/core";
import { afterEach, expect, it, vi } from "vitest";
import { conversation } from "../../../tests/fixtures/conversation";
import { cached, remember } from "../../records/archive";
import { astra, type Verdict } from "../../records/call";
import { recover } from "../../records/recovery";
import { outline } from "../../records/summary";
import { publish } from "./replacement";
import { analyze } from "./run";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
afterEach(() => vi.resetAllMocks());

it.each(["lost mic", "gap in the meter"])(
  "the timeline, reopening and Stats agree immediately after a %s",
  async (condition) => {
    const call = conversation();
    call.review = undefined;
    if (condition === "lost mic") call.ranges.you = [[8000, 17000]];
    else call.measures.push({ kind: "gap", startMs: 3450, endMs: 4900 });
    remember(call);
    vi.mocked(invoke).mockImplementation(async (name) => {
      if (name !== "review_call") return;
      return {
        language: "English",
        complete: true,
        audioRanges: call.ranges.you,
        videoFrames: [],
        findings: [],
        goal: {
          rating: "yes",
          turnId: "second",
          quote: "Friday morning",
          reason: "You named a time.",
        },
      };
    });
    await analyze(call.id, { model: astra, language: "en", revision: 1, video: false });
    const saved = cached(call.id);
    if (!saved) throw new Error("Missing call");
    expect(saved.review?.state).toBe("partial");
    expect(recover(saved).review?.state).toBe("partial");
    expect(outline(saved).goal).toBeUndefined();
    expect(outline(saved).result?.state).toBe("partial");
  },
);

it("a disagreement belongs to the cited claim, not every future claim about the same turn", () => {
  const call = conversation();
  const prior = call.review;
  if (!prior?.goal) throw new Error("Missing example");
  const original = prior.goal;
  call.previousReview = prior;
  call.decisions["verdict-goal"] = { state: "dismiss" };
  const apply = (changes: Partial<Verdict>) =>
    publish(call, { ...prior, goal: { ...original, ...changes } }, "English").decisions;
  expect(apply({})).toHaveProperty("verdict-goal");
  expect(apply({ reason: "You specified a time." })).not.toHaveProperty("verdict-goal");
  expect(apply({ quote: "Friday morning" })).not.toHaveProperty("verdict-goal");
  expect(apply({ evidenceId: "agreed", evidenceQuote: "Friday it is." })).not.toHaveProperty(
    "verdict-goal",
  );
});
