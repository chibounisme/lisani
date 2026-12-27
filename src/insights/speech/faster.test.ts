import { expect, it } from "vitest";
import { paceSample } from "../../../tests/fixtures/paceSample";
import { blankCall, type Turn } from "../../records/call";
import { faster, LivePace, paceMoments } from "./faster";

function longAnswer(fast = 10, ar = false) {
  const call = blankCall({ title: "A visit", scene: { situation: "Say when", listener: "Host" } });
  const parts = paceSample(ar, fast);
  const turn: Turn = {
    id: "one",
    speaker: "you",
    text: parts
      .map((p) => p.text)
      .join("")
      .trim(),
    fragments: parts,
    startMs: 0,
    endMs: 20_000,
  };
  call.turns = [turn];
  call.status = "complete";
  call.durationMs = turn.endMs;
  call.measures = [{ kind: "speech", startMs: 0, endMs: turn.endMs }];
  call.ranges.you = [[0, turn.endMs]];
  return { call, turn, parts };
}

it.each([false, true])("ties a sustained change to the faster interval, Arabic %s", (arabic) => {
  const { call, turn } = longAnswer(10, arabic);
  const expected = { startMs: 10_000, endMs: 20_000 };
  expect(faster(call, turn, 20)).toEqual(expected);
  expect(paceMoments(call, turn)).toEqual([expected]);
});

it.each([0, 1, 5, 16, 20])("doesn't flag a brief burst or steady speech (%i)", (fast) => {
  const { call, turn } = longAnswer(fast);
  expect(paceMoments(call, turn)).toEqual([]);
});

it.each(["mute", "gap", "clipping", "overlap"] as const)(
  "rejects a %s in either interval",
  (kind) => {
    for (const startMs of [1600, 11000]) {
      const { call, turn } = longAnswer();
      call.measures.push({ kind, startMs, endMs: startMs + 150 });
      expect(paceMoments(call, turn)).toEqual([]);
    }
  },
);

it.each(["playback", "caption", "silent", "pause"] as const)(
  "does not compare pace against uncertain %s audio in the earlier stretch",
  (issue) => {
    const { call, turn } = longAnswer();
    const span = { startMs: 1700, endMs: 2700 };
    if (issue === "playback") call.playbackMatches = [[1700, 2700]];
    if (issue === "caption")
      call.turns.push({ ...span, id: "other", speaker: "partner", text: "Right." });
    if (issue === "silent" || issue === "pause") {
      call.measured = [
        {
          ...span,
          turnId: turn.id,
          delivery: {
            signal: issue === "silent" ? "noSpeech" : "usable",
            speechMs: issue === "silent" ? 0 : 400,
            spanMs: issue === "silent" ? 0 : 1000,
            gaps: issue === "silent" ? [] : [{ startMs: 200, endMs: 800 }],
            pitchChange: null,
            ending: null,
          },
        },
      ];
    }
    expect(paceMoments(call, turn)).toEqual([]);
  },
);

it.each([
  "repeat",
  "phrase",
  "switch",
  "filler",
  "number",
  "drift",
  "missing",
  "correction",
  "partner",
  "pause",
])("holds back unreliable caption timing or content (%s)", (why) => {
  const { call, turn, parts } = longAnswer();
  const part = parts[12];
  if (!part) throw new Error("Missing example");
  if (why === "repeat") part.text = " so so some time";
  if (why === "phrase") part.text = " morning so morning so";
  if (why === "switch") part.text = " عندي موعد غدوة الصباح";
  if (why === "filler") part.text = " uh some time now";
  if (why === "number") part.text = " at 100 on Monday";
  if (why === "drift") part.startMs -= 1300;
  if (why === "missing")
    call.ranges.you = [
      [0, 3000],
      [3400, 20_000],
    ];
  if (why === "correction") turn.original = "A different phrase";
  if (why === "partner") call.partnerSpeech = [[15000, 15100]];
  if (why === "pause")
    call.measures = [
      { kind: "speech", startMs: 0, endMs: 500 },
      { kind: "speech", startMs: 1250, endMs: 20_000 },
    ];
  turn.text = parts
    .map((p) => p.text)
    .join("")
    .trim();
  expect(paceMoments(call, turn)).toEqual([]);
});

it("only cues fresh speech, once, even when old fragments arrive in a burst", () => {
  const { call, parts } = longAnswer();
  for (const delay of [90, 900]) {
    const cue = new LivePace();
    for (const part of parts) cue.received({ ...part, speaker: "you" }, part.endMs + delay);
    expect(cue.quicker(call, 20_100)).toBe(delay === 90);
    expect(cue.quicker(call, 20_140)).toBe(false);
    expect(cue.quicker(call, 23_000)).toBe(false);
  }
});
