import { expect, it } from "vitest";
import { conversation } from "../../../tests/fixtures/conversation";
import { overlaps } from "../../insights/speech/overlaps";
import type { Call, Turn } from "../../records/call";
import { recover } from "../../records/recovery";
import { byTurn, highlights, momentAt, notesFor } from "./notes";
import { blankSource, timelineRows } from "./rows";

function missing(startMs: number): Turn {
  return { id: `missing-${startMs}`, startMs, endMs: startMs + 400, text: "", speaker: "you" };
}

function interrupted(): Call {
  const call = conversation();
  const clips = [22000, 23200, 25000, 26400, 28000].map(missing);
  const partner: Turn = {
    id: "question",
    speaker: "partner",
    text: "When will you be free?",
    startMs: 20000,
    endMs: 29100,
  };
  call.durationMs = 33000;
  call.turns = [partner, ...clips, missing(30000)];
  call.partnerSpeech = [[20000, 29600]];
  call.measures = clips.map(({ startMs, endMs }) => ({ kind: "speech", startMs, endMs }));
  call.moments = [
    ...clips.map(({ id, startMs, endMs }) => ({
      id: `overlap-${startMs}-${endMs}`,
      startMs,
      endMs,
      kind: "overlap" as const,
      turnId: id,
    })),
    { id: "orphan", kind: "overlap", startMs: 29200, endMs: 29400 },
  ];
  call.review = undefined;
  return call;
}

const rows = (call: Call) => timelineRows(call, byTurn(call, notesFor(call)));

it("uses a partner caption only in the missing part of a partially recorded reply", () => {
  const call = conversation();
  call.partnerSpeech = [[0, 800]];
  const clip = missing(7600);
  call.turns.splice(3, 0, clip);
  call.measures.push({ kind: "speech", startMs: clip.startMs, endMs: clip.endMs });
  expect(blankSource(call, clip)).toBeUndefined();
  expect(overlaps(call)).toEqual([]);

  call.recoveredRanges = {
    you: call.ranges.you,
    partner: [
      [0, 7650],
      [8500, 17000],
    ],
  };
  const saved = recover(call);
  expect(blankSource(saved, clip)).toBe("uncaptioned");
  expect(overlaps(saved)).toEqual([{ kind: "overlap", startMs: 7650, endMs: 8000 }]);
  expect(notesFor(saved).some((n) => n.kind === "overlap")).toBe(false);
});

it("folds a run of uncertain mic detections without masking the next independent interval", () => {
  const call = interrupted();
  const saved = structuredClone(call);
  expect(notesFor(call)).toEqual([]);
  expect(rows(call)).toEqual([
    call.turns[0],
    { id: "missing-22000", clips: call.turns.slice(1, 6) },
    missing(30000),
  ]);
  expect(call).toEqual(saved);
  call.partnerSpeech = undefined;
  expect(rows(call)).toHaveLength(3);
});

it("keeps a longer mic segment visible even when the partner speaks at both edges", () => {
  const call = interrupted();
  const turn = missing(30000);
  turn.endMs = 32000;
  call.turns[6] = turn;
  call.partnerSpeech?.push([30000, 30320], [31680, 32000]);
  call.measures.push({ kind: "speech", startMs: 30000, endMs: 32000 });
  expect(blankSource(call, turn)).toBe("microphone");
  expect(rows(call).at(-1)).toBe(turn);
  call.measures.pop();
  expect(blankSource(call, turn)).toBe("uncaptioned");
  expect(rows(call)).toHaveLength(2);
});

it("keeps corrected captions and bookmarks visible with their original links", () => {
  const call = interrupted();
  call.turns[3] = { ...missing(25000), text: "Yes.", original: "" };
  call.moments.push({
    kind: "manual",
    id: "mark",
    turnId: "missing-26400",
    startMs: 26400,
    endMs: 26600,
  });
  call.decisions.mark = { state: "keep" };
  expect(rows(call)).toMatchObject([
    { id: "question" },
    { clips: [missing(22000), missing(23200)] },
    { text: "Yes." },
    missing(26400),
    missing(28000),
    missing(30000),
  ]);
  expect(momentAt(call, 26400, "kept").note?.id).toBe("mark");
});

it("keeps explicit decisions accessible and never promotes an overlap on timing alone", () => {
  const call = interrupted();
  call.decisions["overlap-22000-22400"] = { state: "dismiss" };
  call.decisions["overlap-23200-23600"] = { state: "keep" };
  call.decisions["overlap-25000-25400"] = { difficulty: "yes" };
  const notes = notesFor(call);
  expect(notes).toHaveLength(3);
  expect(highlights(call, notes).listen).toBeUndefined();
  expect(momentAt(call, 23200, "kept").turn?.id).toBe("missing-23200");
  expect(momentAt(call, 25000, "difficult").note?.id).toBe("overlap-25000-25400");
  expect(rows(call).slice(1, 4)).toEqual([missing(22000), missing(23200), missing(25000)]);
});

it("keeps an explicit marker reachable when its turn is missing from a recovered call", () => {
  const call = interrupted();
  call.decisions.orphan = { state: "keep" };
  const orphan = call.moments.find((m) => m.id === "orphan");
  if (!orphan) throw new Error("Missing marker");
  orphan.turnId = "removed";
  expect(rows(call)).toContainEqual(orphan);
  orphan.startMs = 30000;
  orphan.endMs = 30300;
  expect(momentAt(call, 30000, "kept").turn).toEqual(missing(30000));
  expect(byTurn(call, notesFor(call)).get("missing-30000")).toEqual([orphan]);
});
