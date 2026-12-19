import { expect, test } from "vitest";
import { Timeline } from "./timeline";

function fragment(start: number, end: number, delta: string) {
  return { type: "session.input_transcript.delta", start_ms: start, end_ms: end, delta };
}

test("server clock alignment keeps late input in the right turn and out of the partner line", () => {
  const t = new Timeline();
  t.startClip(8100, 1200);
  t.receive(fragment(4900, 5120, "Earlier."), 8200, false, true);
  t.receive(fragment(8350, 8800, "I I"), 8550, false, true);
  t.waitForReply(9300);
  t.receive(
    { ...fragment(9400, 9530, "Which day?"), type: "session.output_transcript.delta" },
    9510,
    false,
    true,
  );
  t.receive(fragment(8850, 9430, " agree."), 9810, false, true);
  t.receive(fragment(16200, 16930, "Another reply."), 17000, false, true);
  t.stop();
  expect(t.segments()).toEqual([{ text: "I I agree.", startMs: 250, endMs: 1200 }]);
  expect(t.output).toBe("Which day?");
});
test("late partner speech and invalid time ranges cannot create a reply or visual anchor", () => {
  const t = new Timeline();
  t.startClip(9500, 1000);
  t.receive(fragment(9800, 9800, "No duration"), 9900, true, false);
  t.receive(fragment(9800, NaN, "Broken"), 9950, true, false);
  t.waitForReply(10500);
  t.receive(
    { ...fragment(5200, 5470, "Earlier."), type: "session.output_transcript.delta" },
    10600,
    true,
    false,
  );
  expect(t.output).toBe("");
  expect(t.segments()).toEqual([]);
});
