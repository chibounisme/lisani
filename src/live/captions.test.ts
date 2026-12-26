import { afterEach, expect, test, vi } from "vitest";
import { Captions, PartnerCaptions } from "./captions";
import type { Caption } from "./session";

const fragment = {
  type: "session.input_transcript.delta",
  event_id: "evt_input_1",
  start_ms: 1600,
  end_ms: 1800,
  delta: " we",
};

test("Live deltas keep their original spaces, repeats and speaker-specific event IDs", () => {
  const captions = new Captions();
  const input = { speaker: "you", eventId: "evt_input_1", text: " we", startMs: 1600, endMs: 1800 };
  expect(captions.read(fragment)).toEqual(input);
  expect(captions.read(fragment)).toBeUndefined();
  expect(captions.read({ ...fragment, type: "session.output_transcript.delta" })).toEqual({
    ...input,
    speaker: "partner",
  });
  expect(captions.read({ ...fragment, event_id: "evt_input_2" })).toEqual({
    ...input,
    eventId: "evt_input_2",
  });
  expect(captions.read({ ...fragment, event_id: undefined, delta: " " })?.text).toBe(" ");
});

test("invalid transcript data and instructions never become a quote or consume a valid event", () => {
  const captions = new Captions();
  for (const fields of [
    { type: "session.instructions.appended" },
    { type: "session.output_audio.delta" },
    { delta: ["wrong"] },
    { delta: null },
    { delta: "" },
    { start_ms: -1 },
    { start_ms: 0.1 },
    { start_ms: 1800 },
    { start_ms: 1900 },
    { end_ms: NaN },
    { end_ms: null },
    { end_ms: "1800" },
    { end_ms: 0x1_0000_0000 },
  ])
    expect(captions.read({ ...fragment, ...fields })).toBeUndefined();
  expect(captions.read(fragment)?.text).toBe(" we");
});

afterEach(() => vi.useRealTimers());

function output(startMs: number, text: string): Caption {
  return { speaker: "partner", text, startMs, endMs: startMs + 150 };
}

test("partner captions follow the call clock while preserving the order of overlapping words", () => {
  vi.useFakeTimers();
  const shown: string[] = [];
  const clock = performance.now();
  const pending = new PartnerCaptions(
    () => performance.now() - clock,
    (c) => shown.push(c.text),
  );
  pending.add(output(50, "C’est"));
  pending.add(output(43, " bon."));
  pending.add(output(120, " غدوة."));
  expect(shown).toEqual([]);
  vi.advanceTimersByTime(51);
  expect(shown).toEqual(["C’est", " bon."]);
  vi.advanceTimersByTime(70);
  expect(shown).toEqual(["C’est", " bon.", " غدوة."]);
  pending.add(output(0, "Already played"));
  expect(shown.at(-1)).toBe("Already played");
});

test("the final clock excludes only wholly unplayed output and never advances while draining", () => {
  vi.useFakeTimers();
  const shown: Caption[] = [];
  let elapsed = 10;
  const pending = new PartnerCaptions(
    () => elapsed,
    (caption) => shown.push(caption),
  );
  pending.add(output(100, "Unheard"));
  pending.add(output(90, "Started before hangup"));
  elapsed = 100;
  pending.stop();
  elapsed += 1500;
  vi.advanceTimersByTime(1500);
  const earlier = output(42, "Delivered earlier");
  pending.add(earlier);
  pending.add(output(100, "After hangup"));
  expect(shown).toEqual([output(90, "Started before hangup"), earlier]);
  expect(vi.getTimerCount()).toBe(0);
});
