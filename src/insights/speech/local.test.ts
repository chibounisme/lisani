import { expect, it } from "vitest";
import { conversation } from "../../../tests/fixtures/conversation";
import { outline } from "../../records/summary";
import { notesFor } from "../../replay/timeline/notes";
import { localMoments } from "./local";

it("uses the same valid reply and pause boundaries in Stats and replay", () => {
  const call = conversation();
  const second = call.measured[1];
  if (!second) throw new Error("Missing sample");
  call.measured.push(
    structuredClone(second),
    { ...second, turnId: "choice" },
    { ...second, turnId: "first", startMs: 2000, endMs: 8000 },
  );
  expect(localMoments(call).moments.filter((m) => m.kind === "pause")).toMatchObject([
    { turnId: "second", startMs: 11400, endMs: 12200 },
  ]);
  call.measured = [second];
  second.delivery.gaps = [{ startMs: 1000, endMs: 1050 }];
  expect(outline(call).delivery).toBeUndefined();
  expect(localMoments(call).moments.some((m) => m.kind === "pause")).toBe(false);
});

it.each(["mute", "gap", "playback", "partner", "missing", "noSpeech"] as const)(
  "keeps only the manual mark on an unreliable %s stretch, retaining clean nearby cues",
  (reason) => {
    const call = conversation();
    const turn = call.turns[1];
    const sample = call.measured[0];
    if (!turn || !sample) throw new Error("Missing reply");
    const blocked = { startMs: 1200, endMs: 2100 };
    turn.text = "أممم أنا أنا وصلت";
    turn.fragments = [
      { ...blocked, text: "أممم " },
      { startMs: 3100, endMs: 3700, text: "أنا أنا " },
      { startMs: 4000, endMs: 5000, text: "وصلت" },
    ];
    call.measures.push({ ...blocked, kind: "quiet" });
    if (reason === "mute" || reason === "gap") call.measures.push({ ...blocked, kind: reason });
    if (reason === "playback") call.playbackMatches = [[1200, 2100]];
    if (reason === "partner") call.partnerSpeech = [[1200, 2100]];
    if (reason === "missing") call.ranges.you = [[2100, 17000]];
    if (reason === "noSpeech") {
      sample.delivery = { ...sample.delivery, signal: "noSpeech", speechMs: 0, spanMs: 0 };
      sample.endMs = 2100;
    }
    const mark = { id: "mark", kind: "manual" as const, startMs: 1400, endMs: 1401 };
    call.moments = [mark];
    call.decisions.mark = { state: "keep" };
    const notes = localMoments(call).moments.filter(
      (m) => m.startMs < 7000 && m.kind !== "overlap",
    );
    expect(notes).toEqual([
      mark,
      {
        id: "repeat-3100-3700",
        kind: "repeat",
        startMs: 3100,
        endMs: 3700,
        turnId: "first",
        text: "أنا أنا",
      },
    ]);
  },
);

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

it("keeps an archived overlap mask until playout can resolve it", () => {
  const call = conversation();
  const mask = { kind: "overlap" as const, startMs: 11500, endMs: 11800 };
  call.measures.push(mask);
  const before = localMoments(call);
  expect(before.moments.some((m) => m.kind === "pause")).toBe(false);
  expect(before.measures).toContainEqual(mask);
  const after = localMoments({ ...call, ...before, partnerSpeech: [[0, 950]] });
  expect(after.moments.some((m) => m.kind === "pause")).toBe(true);
  expect(after.measures).not.toContainEqual(mask);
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

it("preserves a chosen time without the unsupported label when the mic is ambiguous", () => {
  const call = conversation();
  Object.assign(call, localMoments(call));
  const id = "repeat-1000-7000";
  call.decisions[id] = { state: "keep", difficulty: "yes" };
  call.playbackMatches = [[1000, 2000]];
  Object.assign(call, localMoments(call));
  expect(call.moments.filter((m) => m.id === id)).toEqual([
    { id, kind: "manual", turnId: "first", startMs: 1000, endMs: 7000 },
  ]);
  expect(outline(call).kept).toMatchObject({ kind: "manual", atMs: 1000 });
  call.playbackMatches = [];
  Object.assign(call, localMoments(call));
  expect(call.moments.filter((m) => m.id === id)).toMatchObject([{ kind: "repeat", text: "I I" }]);
  expect(outline(call).difficult).toMatchObject({ kind: "repeat", atMs: 1000 });
});

it("retains a caption cue up to a sub-frame boundary but never spans an overlap", () => {
  const call = conversation();
  const first = call.turns[1];
  if (!first) throw new Error("Missing turn");
  first.startMs = 1128;
  first.endMs = 1524;
  call.partnerSpeech = [[1519, 1660]];
  call.measured = [];
  const repeat = () => localMoments(call).moments.find((m) => m.kind === "repeat");
  expect(repeat()).toMatchObject({ startMs: 1128, endMs: 1519, text: "I I" });
  call.partnerSpeech = [[1504, 1660]];
  expect(repeat()).toBeUndefined();
  call.partnerSpeech = [[1240, 1245]];
  expect(repeat()).toBeUndefined();
  call.partnerSpeech = [[1100, 1134]];
  expect(repeat()).toMatchObject({ startMs: 1134, endMs: 1524 });
  call.gaps.push({ track: "you", startMs: 1128, endMs: 1132, reason: "missing" });
  expect(repeat()).toBeUndefined();
});
