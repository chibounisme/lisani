import { rate } from "../../../records/pcm";

export const maxDelayMs = 240;
const perMs = rate / 1000;
const frame = 20 * perMs;

// Compare sparse points at every possible playout delay. Include competing
// lags at the recording's edge so a periodic tone cannot match by default.
function lag(mic: Float32Array, playback: Float32Array, lead: number) {
  const first = Math.min(100 * perMs, Math.floor(mic.length / 3));
  const count = 192;
  const stride = Math.floor((mic.length - first) / count);
  const points = Array.from({ length: count }, (_, i) => first + i * stride + ((i * 17) % stride));
  const power = points.reduce((sum, i) => sum + (mic[i] ?? 0) ** 2, 0);
  if (power < count * 0.002 ** 2) return;

  const scores = new Float64Array(Math.min(lead + first, maxDelayMs * perMs) + 1);
  let best = 0;
  for (let delay = 0; delay < scores.length; delay++) {
    let reference = 0,
      dot = 0;
    for (const i of points) {
      const sample = playback[i + lead - delay] ?? 0;
      reference += sample * sample;
      dot += sample * (mic[i] ?? 0);
    }
    const score = reference ? (dot * dot) / (reference * power) : 0;
    scores[delay] = score;
    if (score > (scores[best] ?? 0)) best = delay;
  }
  if (best > lead || (scores[best] ?? 0) < 0.9999) return;
  if (scores.some((s, i) => Math.abs(best - i) > 2 * perMs && s > 0.96)) return;
  return best;
}

export function playbackDelay(mic: Float32Array, playback: Float32Array) {
  const lead = playback.length - mic.length;
  if (mic.length < 240 * perMs || lead < 0 || lead > maxDelayMs * perMs) return;
  const delay = lag(mic, playback, lead);
  if (delay === undefined) return;
  const reference = playback.subarray(lead - delay);
  let dot = 0,
    power = 0;
  for (let i = 0; i < mic.length; i++) {
    const sample = mic[i] ?? 0,
      played = reference[i] ?? 0;
    if (Math.abs(sample) >= 0.98 || Math.abs(played) >= 0.98) return;
    dot += sample * played;
    power += played * played;
  }
  const gain = dot / power;
  if (!(Math.abs(gain) >= 0.01 && Math.abs(gain) <= 1)) return;

  // A quiet voice mixed into even one frame must keep the interval open.
  // Only a nearly exact scaled copy with residuals near PCM rounding qualifies.
  let active = 0;
  for (let start = 0; start < mic.length; start += frame) {
    const end = Math.min(mic.length, start + frame);
    let energy = 0,
      residual = 0;
    for (let i = start; i < end; i++) {
      const sample = mic[i] ?? 0,
        error = sample - gain * (reference[i] ?? 0);
      if (Math.abs(error) > 0.0006) return;
      energy += sample * sample;
      residual += error * error;
    }
    const count = end - start;
    if (residual > count * 0.00012 ** 2 || residual > energy * 1e-4 + count * (2 / 32768) ** 2)
      return;
    if (energy > count * 0.002 ** 2) active += count;
  }
  if (active >= 160 * perMs) return delay;
}
