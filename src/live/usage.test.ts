import { expect, it } from "vitest";
import { snapshot } from "./usage";

it("reads provider seconds once, with video inside the voice clock", () => {
  expect(snapshot({ seconds: 15 }, true)).toEqual({
    voiceMs: 15000,
    standbyMs: 0,
    videoMs: 0,
    reported: true,
  });
  const data = { seconds: 90, active_seconds: 60, paused_seconds: 30, video_seconds: 20 };
  const running = { voiceMs: 60000, standbyMs: 30000, videoMs: 20000, reported: false };
  expect(snapshot(data, false)).toEqual(running);
  expect(snapshot({ ...data, active_seconds: undefined }, false)).toEqual(running);
  expect(snapshot({ ...data, paused_seconds: undefined }, false)).toEqual(running);
});

it.each([
  null,
  {},
  { seconds: NaN },
  { seconds: -20 },
  { seconds: 2.5 },
  { seconds: "20" },
  { seconds: 0x1_0000_0000 },
  { seconds: 20, video_seconds: 21 },
  { seconds: 20, active_seconds: 22 },
  { seconds: 20, paused_seconds: 25 },
  { seconds: 20, active_seconds: 17, paused_seconds: 4 },
  { seconds: 20, active_seconds: 20, video_seconds: -1 },
])("rejects malformed provider totals %j", (data) => {
  expect(snapshot(data, true)).toBeUndefined();
});
