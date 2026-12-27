import { expect, it } from "vitest";
import { chunk, setupJournal, start } from "../../tests/fixtures/journal";
import { wholeCall, windows } from "../insights/review/coverage";
import { applyResult, begin, request } from "../insights/review/requests";
import { astra, type Range, type ReviewResult } from "./call";
import { readRecord } from "./decode/record";
import { recover } from "./recovery";

const { save } = setupJournal();
const options = { model: astra, language: "en", video: false } as const;
const unknown = { rating: "insufficient", turnId: "", reason: "" } as const;

function result(complete: boolean, audioRanges: Range[]): ReviewResult {
  return {
    complete,
    audioRanges,
    language: "English",
    goal: unknown,
    clarity: unknown,
    relevance: unknown,
    findings: [],
    videoFrames: [],
  };
}

it.each(["you", "partner"] as const)(
  "preserves the native %s intervals before and after resuming at ten minutes",
  async (track) => {
    const { journal } = start();
    for (const speaker of ["you", "partner"] as const) {
      for (let i = 0; i < 10; i++) {
        const offset = speaker === track && i === 5 ? 1 : 0;
        journal.chunk(chunk(i * 60_000 + offset, 60_000 - offset, speaker));
      }
      journal.chunk(chunk(600_001, 9999, speaker));
    }
    journal.caption({ speaker: "partner", startMs: 800, endMs: 1400, text: "How many?" });
    journal.caption({ speaker: "you", startMs: 600_200, endMs: 601_000, text: "Two." });
    const call = await journal.finish(610_000, true);
    const first: Range[] = [[0, 600_000]];
    const split: Range[] = [
      [0, 300_000],
      [300_001, 600_000],
    ];
    const last: Range = [600_001, 610_000];
    const you = track === "you" ? split : first;
    const partner = track === "partner" ? split : first;
    const recoveredRanges = { you: [...you, last], partner: [...partner, last] };
    expect(save.mock.calls.at(-1)?.[0].ranges).toMatchObject(recoveredRanges);
    expect(call.ranges).toMatchObject(recoveredRanges);
    const pending = applyResult(
      call,
      begin(call, options),
      [0, 600_000],
      result(false, you),
      false,
    );
    expect(pending.audioMissing).toEqual([]);
    const saved = readRecord({ ...call, review: pending, recoveredRanges }, call.id);
    const reopened = recover(saved.call);
    expect(reopened.status).toBe("complete");
    const resumed = begin(reopened, options);
    const remaining: Range = [600_000, 610_000];
    expect(windows(reopened, resumed)).toEqual([remaining]);
    expect(request(reopened, resumed, 1, "last", remaining).complete).toBe(true);
    const checked = applyResult(reopened, resumed, remaining, result(true, [last]), true);
    expect(wholeCall(reopened, { ...checked, state: "complete" })).toBe(true);
    expect(checked.audioRanges).toEqual(recoveredRanges.you);
  },
);

it("resumes an older rounded journal without retrying an unrecorded millisecond", async () => {
  const { journal } = start();
  journal.caption({ speaker: "partner", startMs: 0, endMs: 500, text: "How many?" });
  journal.caption({ speaker: "you", startMs: 1500, endMs: 1900, text: "Two." });
  const call = await journal.finish(2000, true);
  call.ranges.you = [[0, 2000]];
  call.ranges.partner = [[0, 2000]];
  const reviewed: Range[] = [
    [0, 500],
    [501, 1000],
  ];
  const review = applyResult(call, begin(call, options), [0, 1000], result(false, reviewed), false);
  expect(review.audioMissing).toEqual([[500, 501]]);
  const reopened = recover({
    ...call,
    review,
    recoveredRanges: {
      you: [
        [0, 500],
        [501, 2000],
      ],
      partner: [[0, 2000]],
    },
  });
  expect(reopened.review?.audioMissing).toEqual([]);
  expect(windows(reopened, begin(reopened, options))).toEqual([[1000, 2000]]);
  expect(call.ranges.you).toEqual([[0, 2000]]);
});
