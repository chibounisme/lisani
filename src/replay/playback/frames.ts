import type { Span } from "../../desktop";
import type { Call, Chunk, Range } from "../../records/call";

export function cameraBreaks(gaps: Call["gaps"], measures: Call["measures"]): Span[] {
  return [
    ...gaps.filter((g) => g.track === "camera"),
    ...measures.filter((m) => m.kind === "mute" || m.kind === "cameraOff"),
  ];
}

export function cameraRange(camera: Range[], at: number, breaks: Span[]): Range | undefined {
  // The last frame can linger for 90 ms, but a short mute can split a saved range.
  const range = camera.findLast(([a, b]) => a <= at && at < b + 90);
  if (!range) return;
  let [from, to] = range;
  for (const { startMs, endMs } of breaks) {
    if (endMs <= at) from = Math.max(from, endMs);
    else if (startMs > at) to = Math.min(to, startMs);
    else return;
  }
  if (from < to) return [from, to];
}

export function cameraFrame(list: Chunk[], at: number, from: number, to = Infinity) {
  return list.findLast(
    (f) =>
      f.track === "camera" && f.atMs >= from && f.atMs < to && f.atMs <= at && at - f.atMs < 310,
  );
}

export function adjacentFrames(list: Chunk[], current: Chunk, [from, to]: Range) {
  const nearby = list.filter((f) => f.track === "camera" && f.atMs >= from && f.atMs < to);
  return {
    previous: nearby.findLast((f) => f.atMs < current.atMs)?.atMs,
    next: nearby.find((f) => f.atMs > current.atMs)?.atMs,
  };
}
