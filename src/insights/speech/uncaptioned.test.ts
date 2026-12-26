import { expect, it } from "vitest";
import { blankCall, type Call } from "../../records/call";
import { addUntranscribed } from "./uncaptioned";

function call(): Call {
  return {
    ...blankCall({ title: "", scene: { listener: "Manager", situation: "Call" } }),
    durationMs: 30000,
    status: "complete",
    ranges: { you: [[0, 30000]], partner: [[0, 30000]], camera: [] },
    turns: [
      { id: "a", speaker: "you", startMs: 1200, endMs: 1800, text: "Sure" },
      { id: "b", speaker: "partner", startMs: 3000, endMs: 4800, text: "What time?" },
    ],
  };
}
it("a short caption cannot account for a 30 second speech segment", () => {
  const entry = call();
  entry.measures = [{ kind: "speech", startMs: 1200, endMs: 30000 }];
  const turns = addUntranscribed(entry);
  expect(turns).toHaveLength(3);
  expect(turns[1]).toMatchObject({ startMs: 2350, endMs: 30000, text: "", speaker: "you" });
  expect(addUntranscribed({ ...entry, turns })).toEqual(turns);
});
it("allows playout drift and excludes short isolated sounds", () => {
  const entry = call();
  entry.measures = [
    { kind: "speech", startMs: 800, endMs: 2200 },
    { kind: "speech", startMs: 7000, endMs: 7140 },
  ];
  entry.partnerSpeech = [
    [2570, 5370],
    [5420, 5500],
    [6000, 6050],
  ];
  expect(addUntranscribed(entry)).toEqual(entry.turns);
});
it("retains a second clear partner response even when only the first got words", () => {
  const entry = call();
  entry.partnerSpeech = [
    [2830, 4750],
    [7800, 8300],
    [8400, 8920],
  ];
  const turns = addUntranscribed(entry);
  expect(turns[2]).toMatchObject({ startMs: 7800, endMs: 8920, speaker: "partner", text: "" });
  expect(addUntranscribed({ ...entry, turns })).toEqual(turns);
});
it("does not invent speech while muted or when there was only a microphone click", () => {
  const entry = call();
  entry.turns = [];
  entry.speechMs = 80;
  entry.measures = [
    { kind: "speech", startMs: 0, endMs: 80 },
    { kind: "mute", startMs: 100, endMs: 30000 },
  ];
  expect(addUntranscribed(entry)).toEqual([]);
  entry.measures.push({ kind: "speech", startMs: 1000, endMs: 1900 });
  expect(addUntranscribed(entry)).toEqual([]);
});
it("preserves the separate timing of uncaptioned speech before and after a turn", () => {
  const entry = call();
  entry.measures = [
    { kind: "speech", startMs: 20, endMs: 580 },
    { kind: "speech", startMs: 4050, endMs: 5950 },
  ];
  const turns = addUntranscribed(entry);
  expect(turns.filter((t) => !t.text).map(({ startMs, endMs }) => [startMs, endMs])).toEqual([
    [20, 580],
    [4050, 5950],
  ]);
});
it("keeps a whole uncaptioned reply if the last PCM block crosses the mute marker", () => {
  const entry = call();
  entry.turns = [];
  entry.speechMs = 1260;
  entry.measures = [
    { kind: "speech", startMs: 0, endMs: 1260 },
    { kind: "mute", startMs: 1259, endMs: 30000 },
  ];
  expect(addUntranscribed(entry)).toMatchObject([{ startMs: 0, endMs: 1259, text: "" }]);
});
