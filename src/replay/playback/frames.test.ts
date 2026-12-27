import { expect, test } from "vitest";
import type { Chunk, Range } from "../../records/call";
import { adjacentFrames, cameraBreaks, cameraFrame, cameraRange } from "./frames";

const frame = (atMs: number): Chunk => ({ track: "camera", atMs, data: "", durationMs: 0 });

test.each(["mute", "cameraOff", "gap"] as const)(
  "replay and frame stepping cannot bridge a short %s inside a continuous camera range",
  (kind) => {
    const span = { startMs: 1020, endMs: 1100 };
    const breaks =
      kind === "gap"
        ? cameraBreaks([{ ...span, track: "camera", reason: "frames" }], [])
        : cameraBreaks([], [{ ...span, kind }]);
    const camera: Range[] = [[900, 1301]];
    const list = [900, 1000, 1040, 1200, 1300].map(frame);
    const view = (at: number) => {
      const range = cameraRange(camera, at, breaks);
      if (!range) return;
      const current = cameraFrame(list, at, ...range);
      if (current) return { at: current.atMs, ...adjacentFrames(list, current, range) };
    };
    expect(view(1019)).toEqual({ at: 1000, previous: 900, next: undefined });
    for (const at of [1020, 1040, 1099, 1100, 1199]) expect(view(at)).toBeUndefined();
    expect(view(1200)).toEqual({ at: 1200, previous: undefined, next: 1300 });
    expect(view(1300)).toEqual({ at: 1300, previous: 1200, next: undefined });
  },
);

test("a mute during the last frame hold cuts it short, even after the mute ends", () => {
  const camera: Range[] = [[1000, 1001]];
  const breaks = cameraBreaks([], [{ kind: "mute", startMs: 1020, endMs: 1050 }]);
  expect(cameraRange(camera, 1019, breaks)).toEqual(camera[0]);
  expect(cameraRange(camera, 1020, breaks)).toBeUndefined();
  expect(cameraRange(camera, 1050, breaks)).toBeUndefined();
  expect(cameraRange(camera, 1090, [])).toEqual(camera[0]);
  expect(cameraRange(camera, 1091, [])).toBeUndefined();
});

test("a new interval takes precedence over the old frame hold and respects overlapping masks", () => {
  const camera: Range[] = [
    [1000, 1001],
    [1070, 1501],
  ];
  const breaks = cameraBreaks(
    [
      { track: "camera", reason: "frames", startMs: 1300, endMs: 1450 },
      { track: "partner", reason: "playback", startMs: 1000, endMs: 1500 },
    ],
    [
      { kind: "speech", startMs: 1000, endMs: 1500 },
      { kind: "mute", startMs: 1250, endMs: 1350 },
      { kind: "cameraOff", startMs: 1010, endMs: 1070 },
    ],
  );
  expect(cameraRange(camera, 1070, [])).toEqual(camera[1]);
  expect(cameraRange(camera, 1070, breaks)).toEqual([1070, 1250]);
  expect(cameraRange(camera, 1350, breaks)).toBeUndefined();
  expect(cameraRange(camera, 1450, breaks)).toEqual([1450, 1501]);
});
