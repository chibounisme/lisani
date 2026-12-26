import { type AudioTrack, maxMs, rate, readSound } from "../../records/pcm";

const perMs = rate / 1000;

export async function readPeaks(
  id: string,
  start: number,
  end: number,
  track: AudioTrack,
  count: number,
  signal: AbortSignal,
) {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= end)
    return [];
  // Unrecorded spans leave a break. An actual silent sample draws a short line.
  const bins = new Float32Array(count).fill(-1);
  const length = (end - start) * perMs;
  for (let from = start; from < end; from += maxMs) {
    if (signal.aborted) return [];
    const to = Math.min(end, from + maxMs);
    const sound = await readSound(id, from, to, track, "playback").catch(() => undefined);
    if (signal.aborted) return [];
    if (!sound) continue;
    const offset = (from - start) * perMs;
    for (const [a, b] of sound.ranges) {
      for (let i = (a - from) * perMs; i < (b - from) * perMs; i++) {
        const bin = Math.floor(((i + offset) * count) / length);
        bins[bin] = Math.max(bins[bin] ?? -1, Math.abs(sound.data[i] ?? 0));
      }
    }
  }
  return [...bins];
}
