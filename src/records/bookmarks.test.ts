import { expect, it } from "vitest";
import { conversation } from "../../tests/fixtures/conversation";
import { corrected } from "../insights/review/corrections";
import { publish } from "../insights/review/replacement";
import { notesFor } from "../replay/timeline/notes";
import { findingId } from "./call";
import { recover } from "./recovery";
import { outline } from "./summary";

function marked() {
  const call = conversation();
  const prior = call.review;
  const success = prior?.findings.find((f) => f.kind === "success");
  const first = prior?.findings[0];
  const turn = call.turns[3];
  if (!prior || !success || !first || !turn) throw new Error("Missing exchange");
  const id = findingId(success);
  call.decisions[id] = { state: "keep", difficulty: "yes" };
  return { call, prior, first, id, turn, success };
}

it("keeps the speaker's bookmark but removes the old advice after a correction", () => {
  const { call, turn, id } = marked();
  const result = corrected(call, turn, "Friday after lunch.");
  for (const sample of [result, recover(result)]) {
    expect(sample.review?.state).toBe("stale");
    expect(outline(sample).difficult).toMatchObject({
      kind: "manual",
      atMs: 9000,
      quote: "Friday after lunch.",
    });
    expect(notesFor(sample).filter((n) => n.id === id)).toEqual([
      { id, kind: "manual", startMs: 9000, endMs: 11000, turnId: "second" },
    ]);
  }
  expect(call.moments).toHaveLength(0);
});

it("keeps a chosen example when a new review no longer marks the same time", () => {
  const { call, prior, first, id, success } = marked();
  call.previousReview = prior;
  const next = { ...prior, findings: [first, { ...success, startMs: 9120 }] };
  const saved = { ...call, ...publish(call, next, "English") };
  expect(outline(saved).kept).toMatchObject({ kind: "manual", atMs: 9000 });
  expect(saved.decisions[id]).toEqual({ state: "keep", difficulty: "yes" });
  const reopened = recover(saved);
  expect(reopened.moments.filter((m) => m.id === id)).toHaveLength(1);
  expect(outline(reopened).kept?.atMs).toBe(9000);
  expect(call.moments).toHaveLength(0);
});

it("keeps a dismissed example hidden and does not bookmark unmarked or duplicate findings", () => {
  const { call, prior, id } = marked();
  call.decisions[id] = { state: "dismiss" };
  call.previousReview = prior;
  const saved = { ...call, ...publish(call, { ...prior, findings: [] }, "English") };
  expect(saved.moments.map((m) => m.id)).toEqual([id]);
  expect(outline(saved).kept).toBeUndefined();
  expect(notesFor({ ...saved, review: prior }).filter((m) => m.id === id)).toHaveLength(1);
});
