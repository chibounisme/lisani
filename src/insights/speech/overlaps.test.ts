import { expect, it } from "vitest";
import { conversation } from "../../../tests/fixtures/conversation";
import type { Call, Moment, Turn } from "../../records/call";
import { addUntranscribed, localMoments } from "./local";

function markers(call: Call) {
  return localMoments(call).moments.filter((m) => m.kind === "overlap");
}

function spoken(): Call {
  const turn: Turn = {
    id: "reply",
    speaker: "you",
    text: "Yes, غدوة",
    startMs: 1000,
    endMs: 5100,
    fragments: [
      { startMs: 1000, endMs: 1400, text: "Yes" },
      { startMs: 1500, endMs: 2100, text: ", " },
      { startMs: 4400, endMs: 5100, text: "غدوة" },
    ],
  };
  return {
    ...conversation(),
    turns: [turn],
    partnerSpeech: [[4000, 5000]],
    measures: [{ kind: "speech", startMs: 1000, endMs: 5100 }],
    measured: [],
  };
}

it("keeps every uncertain interval for review without treating mic bursts as interruptions", () => {
  const call = conversation();
  call.turns = [{ id: "p", speaker: "partner", text: "Hello.", startMs: 0, endMs: 8000 }];
  call.partnerSpeech = [[0, 8000]];
  call.measures = [300, 1300, 2700, 4500, 6800, 7800].map((startMs) => ({
    kind: "speech",
    startMs,
    endMs: startMs + (startMs === 7800 ? 180 : 400),
  }));
  call.turns = addUntranscribed(call);
  expect(call.turns.filter((t) => !t.text)).toHaveLength(5);
  const { measures, moments } = localMoments(call);
  expect(measures.filter((m) => m.kind === "overlap")).toHaveLength(6);
  expect(moments.filter((m) => m.kind === "overlap")).toEqual([]);
});

it("surfaces the strongest continuous captioned intersection once per reply", () => {
  const call = spoken();
  call.partnerSpeech = [
    [900, 1400],
    [1500, 3300],
    [4000, 5000],
  ];
  const result = markers(call);
  expect(result).toEqual([
    { id: "overlap-4400-5000", turnId: "reply", kind: "overlap", startMs: 4400, endMs: 5000 },
  ]);
  expect(markers({ ...call, moments: result })).toEqual(result);
  call.partnerSpeech = [[1000, 1400]];
  expect(markers(call)).toMatchObject([{ turnId: "reply", startMs: 1000, endMs: 1400 }]);
});

it("ignores the time between words, punctuation, slivers and a silent microphone", () => {
  const call = spoken();
  call.partnerSpeech = [
    [1200, 1800],
    [2100, 4450],
  ];
  expect(markers(call)).toEqual([]);
  call.partnerSpeech = [[4000, 5000]];
  call.measures = [{ kind: "speech", startMs: 1100, endMs: 1400 }];
  expect(markers(call)).toEqual([]);
  call.measures = [];
  expect(markers(call)).toEqual([]);
});

it("does not treat edited words or inconsistent fragments as timed audio evidence", () => {
  const call = spoken();
  const turn = call.turns[0];
  if (!turn) throw new Error("Missing reply");
  turn.original = "Yes.";
  expect(markers(call)).toEqual([]);
  delete turn.original;
  turn.text = "Yes, tomorrow";
  expect(markers(call)).toEqual([]);
  turn.fragments = [];
  expect(markers(call)).toEqual([]);
  delete turn.fragments;
  expect(markers(call)).toMatchObject([{ startMs: 4000, endMs: 5000 }]);
});

it("honours local signal quality and measured silence within a turn", () => {
  const call = spoken();
  const sample = conversation().measured[0];
  if (!sample) throw new Error("Missing measurement");
  call.measured = [{ ...sample, turnId: "reply", startMs: 1000, endMs: 5100 }];
  Object.assign(sample.delivery, { signal: "noSpeech", spanMs: 0, speechMs: 0 });
  expect(markers(call)).toEqual([]);
  Object.assign(sample.delivery, { signal: "usable", spanMs: 4100, speechMs: 3300 });
  sample.delivery.gaps = [{ startMs: 3200, endMs: 4000 }];
  expect(markers(call)).toEqual([]);
  sample.delivery.gaps = [];
  expect(markers(call)).toHaveLength(1);
});

it("does not bridge disconnected speech bursts or double-count duplicate fragments", () => {
  const call = spoken();
  call.measures = [
    { kind: "speech", startMs: 4800, endMs: 5000 },
    { kind: "speech", startMs: 4400, endMs: 4600 },
    { kind: "speech", startMs: 4400, endMs: 4600 },
  ];
  expect(markers(call)).toEqual([]);
  call.measures.push({ kind: "speech", startMs: 4600, endMs: 4800 });
  expect(markers(call)).toMatchObject([{ startMs: 4400, endMs: 5000 }]);
});

it.each(["mute", "gap", "clipping"] as const)("masks %s even with aligned words", (kind) => {
  const call = spoken();
  call.measures.push({ kind, startMs: 4550, endMs: 4900 });
  expect(markers(call)).toEqual([]);
});

it("retains a lost clipping measurement as an exclusion and shows only independent mic clipping", () => {
  const call = spoken();
  call.status = "partial";
  call.moments.push({ kind: "clipping", id: "clipping-4550-4900", startMs: 4550, endMs: 4900 });
  const reviewed = localMoments(call);
  expect(reviewed.moments).toEqual([]);
  expect(reviewed.measures).toContainEqual({ kind: "clipping", startMs: 4550, endMs: 4900 });
  call.partnerSpeech = [];
  expect(localMoments(call).moments).toEqual(call.moments);
  call.measures.push({ kind: "clipping", startMs: 4500, endMs: 4800 });
  expect(localMoments(call).moments).toMatchObject([
    { kind: "clipping", startMs: 4500, endMs: 4800 },
  ]);
});

it("does not attribute leaked or muted clipping to the speaker", () => {
  const call = spoken();
  call.playbackMatches = [[1200, 1400]];
  call.measures.push(
    { kind: "mute", startMs: 2800, endMs: 3200 },
    ...[1200, 2000, 2900, 4500].map((startMs) => ({
      kind: "clipping" as const,
      startMs,
      endMs: startMs + 100,
    })),
  );
  expect(localMoments(call).moments.filter((m) => m.kind === "clipping")).toMatchObject([
    { startMs: 2000, endMs: 2100 },
  ]);
});

it.each(["complete", "partial"] as const)(
  "excludes partner speech from pauses until a fresh reading resolves it on a %s call",
  (status) => {
    const call = conversation();
    call.status = status;
    call.partnerSpeech = [[11400, 12200]];
    Object.assign(call, localMoments(call));
    expect(call.moments.some((m) => m.kind === "pause" || m.kind === "overlap")).toBe(false);
    Object.assign(call, localMoments(call));
    expect(call.moments.some((m) => m.kind === "pause" || m.kind === "overlap")).toBe(false);
    for (const sample of call.measured) sample.delivery.gaps = [];
    const { moments } = localMoments(call);
    expect(moments.some((m) => m.kind === "pause")).toBe(false);
    expect(moments.filter((m) => m.kind === "overlap")).toMatchObject([
      { startMs: 11400, endMs: 12200 },
    ]);
  },
);

it("does not restore an old pause across a missing or muted mic segment", () => {
  const call = spoken();
  call.status = "partial";
  call.moments.push({
    kind: "pause",
    id: "pause-4400-5000",
    turnId: "reply",
    startMs: 4400,
    endMs: 5000,
  });
  call.gaps.push({ track: "you", reason: "missing", startMs: 4600, endMs: 4900 });
  expect(localMoments(call).moments).toEqual([]);
  call.gaps = [];
  call.measures.push({ kind: "mute", startMs: 4600, endMs: 4900 });
  expect(localMoments(call).moments).toEqual([]);
});

it.each(["you", "partner"] as const)("requires both recordings and no %s gap", (track) => {
  const call = spoken();
  call.gaps = [{ track, reason: "missing", startMs: 4300, endMs: 5100 }];
  expect(markers(call)).toEqual([]);
  call.gaps = [{ track: "camera", reason: "missing", startMs: 4300, endMs: 5100 }];
  expect(markers(call)).toHaveLength(1);
  call.ranges[track] = [];
  expect(markers(call)).toEqual([]);
});

it("never attributes an identified copy of playback to the speaker", () => {
  const call = spoken();
  call.playbackMatches = [[4300, 5100]];
  expect(markers(call)).toEqual([]);
});

it("falls back to caption timing in a playback gap for masking alone", () => {
  const call = spoken();
  call.partnerSpeech = [[0, 500]];
  call.turns.push({ id: "p", speaker: "partner", text: "Okay", startMs: 4300, endMs: 5000 });
  call.gaps.push({ track: "partner", startMs: 4500, endMs: 5100, reason: "playback" });
  const { measures, moments } = localMoments(call);
  expect(measures.filter((m) => m.kind === "overlap")).toEqual([
    { kind: "overlap", startMs: 4500, endMs: 5000 },
  ]);
  expect(moments.filter((m) => m.kind === "overlap")).toEqual([]);
});

it.each([{ state: "keep" }, { state: "dismiss" }, { difficulty: "yes" }] as const)(
  "preserves an earlier decision %j without a replacement note",
  (decision) => {
    const call = spoken();
    const prior: Moment = {
      id: "overlap-4000-5000",
      kind: "overlap",
      turnId: "reply",
      startMs: 4000,
      endMs: 5000,
    };
    call.moments = [prior, { ...prior, id: "unconfirmed" }];
    call.decisions[prior.id] = decision;
    expect(markers(call)).toEqual([prior]);
    call.turns = [];
    expect(markers(call)).toEqual([prior]);
    call.partnerSpeech = [];
    expect(markers(call)).toEqual([prior]);
  },
);
