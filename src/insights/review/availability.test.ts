import { expect, it } from "vitest";
import { conversation } from "../../../tests/fixtures/conversation";
import { type Assessment, astra, type Call, luna } from "../../records/call";
import { availability } from "./availability";
import { begin, requestScope } from "./requests";

const choice = { model: astra, language: "en", video: false } as const;

function partial(patch?: Partial<Assessment>): Call {
  const call = conversation();
  if (!call.review) throw new Error("Missing review");
  call.review = {
    ...call.review,
    state: "partial",
    goal: undefined,
    clarity: undefined,
    video: false,
    ...patch,
  };
  return call;
}

it("points to the exact missing line from either speaker even after processing the full call", () => {
  const call = partial();
  const [partner, you] = call.turns;
  if (!partner || !you) throw new Error("Missing dialogue");
  partner.text = "  ";
  you.text = "";
  expect(availability(call)).toEqual({ reason: "captionGap", turn: partner });
  partner.text = "Can we meet?";
  expect(availability(call)?.turn).toBe(you);
  expect(requestScope(call, choice)).toBe("full");
  you.text = "Tomorrow?";
  call.review = undefined;
  expect(availability(call)).toBeUndefined();
});

it("keeps recording gaps separate from absent partner turns, mutes and optional video", () => {
  const call = conversation();
  call.video = true;
  call.gaps = [{ track: "camera", startMs: 100, endMs: 300, reason: "camera" }];
  call.measures.push({ kind: "mute", startMs: 300, endMs: 500 });
  expect(availability(call)).toBeUndefined();
  call.turns = call.turns.filter((turn) => turn.speaker === "you");
  expect(availability(call)?.reason).toBe("missingPartner");
  call.gaps.push({ track: "partner", startMs: 2000, endMs: 2400, reason: "playback" });
  expect(availability(call)?.reason).toBe("recordingGap");
  call.gaps = [];
  call.status = "partial";
  expect(availability(call)?.reason).toBe("recordingGap");
});

it("preserves the scope of a failed window while earlier feedback stays visible", () => {
  const call = partial({
    missing: [[6000, 8000]],
    checked: [
      [0, 6000],
      [8000, 17000],
    ],
    audioRanges: [
      [0, 6000],
      [8000, 17000],
    ],
  });
  call.previousReview = conversation().review;
  expect(availability(call)?.reason).toBe("unchecked");
  expect(requestScope(call, choice)).toBe("resume");
  expect(requestScope(call, { ...choice, model: luna })).toBe("full");
  expect(requestScope(call, { ...choice, language: "ar" })).toBe("full");
  call.video = true;
  call.reviewVideo = true;
  expect(requestScope(call, { ...choice, video: true })).toBe("full");
});

it("does not carry contradictory audio coverage into the native resume request", () => {
  const call = partial({ audioMissing: [[1000, 1200]] });
  expect(availability(call)?.reason).toBe("unchecked");
  expect(requestScope(call, choice)).toBe("resume");
  const resume = begin(call, choice);
  expect(resume.missing).toEqual([[1000, 1200]]);
  expect(resume.audioRanges).toEqual([
    [0, 1000],
    [1200, 17000],
  ]);
  expect(call.review?.audioRanges).toEqual([[0, 17000]]);
});

it("does not suggest retrying a missing interval with no microphone recording", () => {
  const call = partial({
    missing: [[7200, 8000]],
    checked: [
      [0, 7200],
      [8000, 17000],
    ],
    audioRanges: [
      [0, 7200],
      [8000, 17000],
    ],
  });
  call.ranges.you = [
    [0, 7200],
    [8000, 17000],
  ];
  expect(requestScope(call, choice)).toBe("unavailable");
  expect(availability(call)?.reason).toBe("recordingGap");
});

it("identifies an unrecorded reply even when all available microphone samples were processed", () => {
  const call = partial({ issue: "media", audioRanges: [[7000, 17000]] });
  call.ranges.you = [[7000, 17000]];
  expect(availability(call)?.reason).toBe("recordingGap");
  if (call.review) call.review.model = luna;
  expect(availability(call)).toBeUndefined();
});

it.each(["pending", "stale", "cancelled", "failed"] as const)(
  "avoids treating a %s attempt as a partial review",
  (state) => {
    const call = partial({ state, checked: [], missing: [[0, 17000]] });
    expect(availability(call)).toBeUndefined();
  },
);
