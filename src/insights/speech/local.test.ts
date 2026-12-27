import { expect, it } from "vitest";
import { conversation } from "../../../tests/fixtures/conversation";
import { notesFor } from "../../replay/timeline/notes";
import { localMoments } from "./local";

it("uses actual partner playout when caption timing differs or a reply is uncaptioned", () => {
  const call = conversation();
  call.partnerSpeech = [
    [200, 1400],
    [9200, 9250],
  ];
  const { moments, measures } = localMoments(call);
  expect(measures.filter((m) => m.kind === "overlap")).toEqual([
    { kind: "overlap", startMs: 1000, endMs: 1400 },
    { kind: "overlap", startMs: 9200, endMs: 9250 },
  ]);
  expect(moments.filter((m) => m.kind === "overlap")).toMatchObject([
    { startMs: 1100, endMs: 1400, turnId: "first" },
  ]);
  call.partnerSpeech = [
    [0, 600],
    [8300, 9400],
  ];
  const again = localMoments({ ...call, measures, moments });
  expect(again.moments.filter((m) => m.kind === "overlap")).toMatchObject([
    { startMs: 9100, endMs: 9400, turnId: "second" },
  ]);
});

it("uses captions to mask uncertain timing without flagging an overlap when playout is unavailable", () => {
  const call = conversation();
  const first = call.turns[0];
  if (first) first.endMs = 1400;
  const { measures, moments } = localMoments(call);
  expect(measures.filter((m) => m.kind === "overlap")).toMatchObject([
    { startMs: 1000, endMs: 1400 },
  ]);
  expect(moments.filter((m) => m.kind === "overlap")).toEqual([]);
  expect(call.turns).toHaveLength(5);
});

it("does not surface a muted segment or failed recording as a pause", () => {
  const call = conversation();
  expect(localMoments(call).moments.some((m) => m.kind === "pause")).toBe(true);
  call.gaps = [{ track: "you", startMs: 11500, endMs: 11800, reason: "missing" }];
  expect(localMoments(call).moments.some((m) => m.kind === "pause")).toBe(false);
  call.gaps = [];
  call.measures.push({ kind: "mute", startMs: 11500, endMs: 11800 });
  expect(localMoments(call).moments.some((m) => m.kind === "pause")).toBe(false);
});

it.each(["keep", "dismiss"] as const)(
  "does not undo %s when a reviewed repeat arrives",
  (state) => {
    const call = conversation();
    Object.assign(call, localMoments(call));
    expect(
      notesFor(call)
        .filter((n) => n.kind === "repeat")
        .map((n) => n.id),
    ).toEqual(["first-repeat-1120-1700"]);
    call.decisions["repeat-1000-7000"] = { state };
    expect(
      notesFor(call)
        .filter((n) => n.kind === "repeat")
        .map((n) => n.id),
    ).toEqual(["repeat-1000-7000"]);
  },
);
