import { expect, it } from "vitest";
import { conversation } from "../../../tests/fixtures/conversation";
import { localMoments } from "../../insights/speech/local";
import { readRecord } from "../../records/decode/record";
import { recover } from "../../records/recovery";
import { notesFor } from "./notes";

it.each([true, false])(
  "respects a saved pause when recovery drops its delivery sample (reviewed: %s)",
  (reviewed) => {
    const call = conversation();
    if (!reviewed) call.review = undefined;
    call.partnerSpeech = [
      [11400, 12200],
      [13100, 13500],
    ];
    Object.assign(call, localMoments(call));
    const sample = call.measured.find((m) => m.turnId === "second");
    if (!sample) throw new Error("Missing sample");
    sample.delivery.spanMs = sample.endMs - sample.startMs + 1;

    const saved = recover(readRecord(call, call.id).call);
    expect(saved.measured.some((m) => m.turnId === "second")).toBe(false);
    const notes = notesFor(saved);
    expect(notes).toContainEqual(
      expect.objectContaining({ kind: "pause", startMs: 11400, endMs: 12200 }),
    );
    expect(notes.filter((n) => n.kind === "overlap")).toMatchObject([
      { startMs: 13100, endMs: 13500 },
    ]);
    expect(saved.measures.filter((m) => m.kind === "overlap")).toHaveLength(2);
  },
);

it("does not attach a lost reply's saved pause to a new uncaptioned row", () => {
  const call = conversation();
  call.review = undefined;
  Object.assign(call, localMoments(call));
  call.turns = call.turns.filter((turn) => turn.id !== "second");
  const saved = recover(readRecord(call, call.id).call);
  expect(saved.turns.some((t) => t.id === "missing-9100")).toBe(true);
  expect(notesFor(saved).some((n) => n.kind === "pause")).toBe(false);
});
