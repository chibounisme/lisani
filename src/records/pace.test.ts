import { expect, it } from "vitest";
import { conversation } from "../../tests/fixtures/conversation";
import { groups } from "../library/stats/series";
import { readSummary } from "./decode/outline";
import { outline } from "./summary";

function replies() {
  const call = conversation();
  const [first, second] = call.turns.filter((t) => t.speaker === "you");
  if (!first || !second || !call.measured[0]) throw new Error("Missing fixture");
  first.text = "I have a meeting on Wednesday after lunch.";
  second.text = "Friday morning would be a good time for me.";
  call.measured[0].delivery.spanMs = 6000;
  return { call, first, second };
}

it("uses all eligible spoken intervals and gives each call one pace estimate", () => {
  const { call, first } = replies();
  const data = readSummary(outline(call));
  expect(data.delivery?.pace).toEqual({ spanMs: 11200, words: 17, atMs: first.startMs });
  expect(data.excerpts?.pace).toBe(first.text);
  const points = groups([data])[0]?.series.pace.points;
  expect(points).toHaveLength(1);
  expect(points?.[0]).toMatchObject({ value: 91, at: 1000 });
});

it("keeps captions with conflicting scripts and incomplete samples out of pace", () => {
  const { call, first, second } = replies();
  for (const language of ["Mixed", "aeb+fr", "Unknown", "Arabic"]) {
    expect(outline({ ...call, language }).delivery?.pace).toBeUndefined();
  }
  second.text += " غدوة";
  expect(outline(call).delivery?.pace).toEqual({ spanMs: 6000, words: 8, atMs: first.startMs });
  call.measures.push({ kind: "overlap", startMs: first.startMs, endMs: first.startMs + 1000 });
  expect(outline(call).delivery?.pace).toBeUndefined();
  call.measures.pop();
  first.endMs += 500;
  expect(outline(call).delivery?.pace).toBeUndefined();
});

it("omits impossible archived rates and timestamps", () => {
  const { call } = replies();
  const out = outline(call);
  if (!out.delivery?.pace) throw new Error("Missing sample");
  for (const patch of [{ words: -1 }, { spanMs: 20000 }, { words: 7 }, { atMs: 18000 }]) {
    const pace = { ...out.delivery.pace, ...patch };
    const row = readSummary({ ...out, delivery: { ...out.delivery, pace } });
    expect(groups([row])[0]?.series.pace.points).toEqual([]);
  }
});
