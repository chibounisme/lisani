import { readMedia } from "./archive";
import type { Chunk, Range, Track } from "./call";
import { addRange } from "./intervals";

export const rate = 16_000;
const perMs = rate / 1000;
export const maxMs = 120_000;
export type AudioTrack = Exclude<Track, "camera">;
type Sound = { data: Float32Array; ranges: Range[] };

export function sampleCount(start: number, end: number) {
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    end <= start ||
    end - start > maxMs
  )
    throw new RangeError("Invalid audio interval");
  return (end - start) * perMs;
}

function decode(chunk: Chunk) {
  const { atMs, durationMs, data } = chunk;
  if (
    !Number.isSafeInteger(atMs) ||
    atMs < 0 ||
    !Number.isSafeInteger(durationMs) ||
    durationMs < 1 ||
    durationMs > maxMs ||
    typeof data !== "string" ||
    data.length > Math.ceil(((durationMs + 1) * perMs * 2) / 3) * 4
  )
    return;
  let raw: string;
  try {
    raw = atob(data);
  } catch {
    return;
  }
  // The final sample block can be rounded to a whole millisecond by the recorder.
  if (!raw.length || raw.length % 2 || Math.abs(raw.length / 2 - perMs * durationMs) >= perMs)
    return;
  return raw;
}

export function samples(media: Chunk[], start: number, end: number, track: AudioTrack): Sound {
  const data = new Float32Array(sampleCount(start, end));
  const ranges: Range[] = [];
  for (const part of media) {
    const { atMs, durationMs } = part;
    if (part.track !== track || atMs >= end || atMs + durationMs <= start) continue;
    const raw = decode(part);
    if (raw === undefined) continue;
    const offset = (atMs - start) * perMs;
    const first = Math.max(0, -offset);
    const limit = Math.min(data.length - offset, raw.length / 2, durationMs * perMs);
    for (let i = first; i < limit; i++) {
      const lo = raw.charCodeAt(i * 2),
        hi = raw.charCodeAt(i * 2 + 1);
      data[i + offset] = (((lo | (hi << 8)) << 16) >> 16) / 32768;
    }
    addRange(ranges, Math.max(start, atMs), Math.min(end, atMs + durationMs), 0);
  }
  return { data, ranges };
}

export async function readSound(
  id: string,
  start: number,
  end: number,
  track: AudioTrack,
  mode: "original" | "playback" = "original",
) {
  const chunks =
    mode === "playback" && track === "you"
      ? await readMedia(id, start, end, track, true)
      : await readMedia(id, start, end, track);
  return samples(chunks, start, end, track);
}
