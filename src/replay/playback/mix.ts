import type { Span } from "../../desktop";
import type { Call, Range, Take } from "../../records/call";
import { addRange, missingRanges } from "../../records/intervals";
import { type AudioTrack, rate, readSound, sampleCount } from "../../records/pcm";

export type AudioGap = Span & { track: AudioTrack };
export type Recording = Pick<Call, "id" | "ranges" | "gaps" | "measures">;
type Layer = { track: AudioTrack; expected: Range[] };

function layers(
  call: Recording,
  start: number,
  end: number,
  gaps: AudioGap[],
  take?: Take,
): Layer[] {
  if (take) return [{ track: take.track, expected: [[start, end]] }];
  const mutes: Range[] = [];
  for (const m of call.measures) {
    if (m.kind === "mute") addRange(mutes, m.startMs, m.endMs, 0);
  }
  return (["you", "partner"] as const)
    .map((track) => {
      const spans: Range[] = [];
      for (const [a, b] of call.ranges[track]) {
        addRange(spans, a, b, 0);
      }
      const expected = spans.flatMap(([a, b]) =>
        missingRanges(Math.max(start, a), Math.min(end, b), track === "you" ? mutes : []),
      );
      // Connection events can overlap audio already flushed to disk.
      if (track === "you") for (const [a, b] of mutes) addRange(spans, a, b, 0);
      for (const event of call.gaps) {
        if (event.track !== track || event.startMs >= end || event.endMs <= start) continue;
        for (const [startMs, endMs] of missingRanges(event.startMs, event.endMs, spans)) {
          if (startMs < end && endMs > start) gaps.push({ track, startMs, endMs });
        }
      }
      return { track, expected };
    })
    .filter((layer) => layer.expected.length);
}

function mix(channel: Float32Array, samples: Float32Array, start: number, ranges: Range[]) {
  const perMs = rate / 1000;
  for (const [a, b] of ranges) {
    for (let i = (a - start) * perMs; i < (b - start) * perMs; i++) {
      channel[i] = Math.max(-1, Math.min(1, (channel[i] ?? 0) + (samples[i] ?? 0)));
    }
  }
}

export async function readMix(call: Recording, [start, end]: Range, take?: Take) {
  const data = new Float32Array(sampleCount(start, end));
  const gaps: AudioGap[] = [];
  const sources = layers(call, start, end, gaps, take);
  const sounds = await Promise.allSettled(
    sources.map(({ track }) => readSound(call.id, start, end, track, "playback")),
  );
  let readable = false;
  for (const [i, layer] of sources.entries()) {
    const result = sounds[i];
    const sound = result?.status === "fulfilled" ? result.value : undefined;
    const { track, expected } = layer;
    for (const [a, b] of expected) {
      const holes = missingRanges(a, b, sound?.ranges ?? []);
      if (sound?.ranges.some(([x, y]) => x < b && y > a)) readable = true;
      for (const [startMs, endMs] of holes) gaps.push({ track, startMs, endMs });
    }
    if (sound) mix(data, sound.data, start, expected);
  }
  gaps.sort((a, b) => a.startMs - b.startMs);
  // A known break in the call keeps the original timeline. A failed read
  // with no remaining source should stop rather than masquerade as silence.
  return { data, gaps, failed: !!sources.length && !readable };
}
