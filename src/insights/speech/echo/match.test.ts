import { expect, it } from "vitest";
import { playbackDelay } from "./match";

const lead = 3840,
  length = 16000;
const shift = 1227;
let phase = 0;
const source = Float32Array.from({ length: length + lead }, (_, i) => {
  phase += 0.065 + 0.015 * Math.sin(i / 1097);
  const gain = 0.3 + 0.13 * Math.cos(i / 617);
  return gain * (Math.sin(phase) + 0.3 * Math.cos(2 * phase) + 0.25 * Math.sin(i / 3));
});
function copy(delay: number, gain: number) {
  return Float32Array.from(
    source.subarray(lead - delay, lead - delay + length),
    (s) => Math.round(s * gain * 32768) / 32768,
  );
}

it.each([0, 1, shift, lead])("finds a delayed, attenuated copy at a lag of %i samples", (lag) => {
  expect(playbackDelay(copy(lag, 0.14), source)).toBe(lag);
  expect(playbackDelay(copy(lag, -0.06), source)).toBe(lag);
});
it("keeps a quiet onset mixed into even one part of the matching signal", () => {
  const mixed = copy(shift, 0.5);
  for (let i = 3901; i < 4101; i++) mixed[i] = (mixed[i] ?? 0) + 0.001 * Math.sin(i / 18);
  expect(playbackDelay(mixed, source)).toBeUndefined();
  expect(playbackDelay(copy(shift, 0.5).reverse(), source)).toBeUndefined();
});
it("rejects silence, weak recordings, clipping and ambiguous periodic matches", () => {
  expect(playbackDelay(new Float32Array(length), source)).toBeUndefined();
  expect(playbackDelay(copy(shift, 0.001), source)).toBeUndefined();
  const full = source.slice();
  full[4900] = 1;
  expect(
    playbackDelay(
      full.slice(lead).map((s) => s / 4),
      full,
    ),
  ).toBeUndefined();
  const periodic = source.map((_, i) => 0.13 * Math.sin((i * Math.PI) / 32));
  expect(
    playbackDelay(
      periodic.slice(lead).map((s) => s / 3),
      periodic,
    ),
  ).toBeUndefined();
  expect(playbackDelay(periodic.slice(lead), periodic.slice(lead))).toBeUndefined();
});
it("requires the entire matching segment, even if the beginning was not captured", () => {
  expect(playbackDelay(copy(shift, 0.35), source.slice(lead - shift + 2))).toBeUndefined();
  expect(playbackDelay(copy(shift, 0.35), source.slice(lead))).toBeUndefined();
  expect(
    playbackDelay(copy(0, 0.35).slice(0, 1600), source.slice(lead, lead + 1600)),
  ).toBeUndefined();
});
