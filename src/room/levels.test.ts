import { expect, it, vi } from "vitest";
import type { Meter } from "../desktop";
import { Levels } from "./levels";

function stream() {
  const levels = new Levels();
  const quiet = vi.fn();
  function sample(at: number, patch: Partial<Meter> = {}) {
    const meter: Meter = {
      recordingId: 1,
      analyzedMs: at,
      interrupted: false,
      clipping: false,
      level: 0.5,
      levels: [],
      speech: true,
      ...patch,
    };
    return levels.observe(meter, at, quiet);
  }
  const fade = (at: number, patch: Partial<Meter> = {}) =>
    sample(at, { level: at < 1500 ? 0.5 : 0.1, ...patch });
  return { levels, quiet, sample, fade };
}

it("marks one sustained fade and gives the speaker time before a second tip", () => {
  const { sample, fade, quiet } = stream();
  for (let at = 0; at < 2400; at += 50) expect(fade(at)).toBeUndefined();
  expect(fade(2400)).toBe("fade");
  expect(quiet.mock.calls).toEqual([[1500, 2400]]);
  expect(fade(2450)).toBe("fade");
  expect(sample(2500, { speech: false })).toBeUndefined();
  for (let at = 2550; at < 4000; at += 50) expect(sample(at, { clipping: true })).toBeUndefined();
  for (let at = 33_000; at < 33_400; at += 50)
    expect(sample(at, { clipping: true })).toBeUndefined();
  expect(sample(33_400, { clipping: true })).toBe("clipping");
  expect(quiet).toHaveBeenCalledTimes(1);
});

it("dismisses just the current warning and keeps the quiet interval before another", () => {
  const { levels, sample } = stream();
  const clip = (at: number) => sample(at, { clipping: true });
  for (let at = 0; at < 400; at += 50) expect(clip(at)).toBeUndefined();
  expect(clip(400)).toBe("clipping");
  levels.dismiss();
  expect(clip(400)).toBeUndefined();
  for (let at = 450; at < 30_400; at += 50) expect(clip(at)).toBeUndefined();
  expect(clip(30_400)).toBe("clipping");
});

it.each([
  { speech: false },
  { clipping: true },
  { interrupted: true },
  { analyzedMs: null },
  { analyzedMs: 0 },
  { recordingId: 2 },
  { level: Number.NaN },
])("requires a continuous speech sample before marking a fade across %o", (gap) => {
  const { fade, quiet } = stream();
  for (let at = 0; at < 2400; at += 50) fade(at);
  expect(fade(2400, gap)).toBeUndefined();
  expect(fade(2450)).toBeUndefined();
  expect(quiet).not.toHaveBeenCalled();
});

it("never warns on silence or counts stale input as sustained clipping", () => {
  const { sample, quiet } = stream();
  for (let at = 0; at <= 1000; at += 20)
    expect(sample(at, { speech: false, clipping: true })).toBeUndefined();
  for (let at = 1020; at <= 2100; at += 20)
    expect(sample(at, { analyzedMs: 1020, clipping: true })).toBeUndefined();
  expect(quiet).not.toHaveBeenCalled();
});

it("starts timing again after a stall, a device change, or a mute", () => {
  const { sample, levels } = stream();
  for (const at of [0, 100, 200, 600, 700, 800])
    expect(sample(at, { clipping: true })).toBeUndefined();
  for (const at of [1000, 1100, 1200])
    expect(sample(at, { clipping: true, recordingId: 2 })).toBeUndefined();
  levels.clear();
  expect(sample(1400, { clipping: true, recordingId: 2 })).toBeUndefined();
});
