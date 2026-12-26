import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { afterEach, expect, test, vi } from "vitest";
import { Partner } from "./partner";
import type { LiveChunk } from "./session";

type Part = { pcm: ArrayBuffer; atMs: number };
type Processor = { process(input: Float32Array[][]): boolean; port: { onmessage: () => void } };

function simulate(sampleRate: number) {
  const parts: Part[] = [];
  let processor!: Processor;
  const world = {
    currentFrame: 0,
    sampleRate,
    AudioWorkletProcessor: class {
      port = {
        postMessage(data: Part | { done: true }) {
          if ("pcm" in data) parts.push(data);
        },
      };
    },
    registerProcessor(name: string, type: new () => Processor) {
      expect(name).toBe("lisani-partner");
      processor = new type();
    },
  };
  runInNewContext(readFileSync(new URL("./partner-capture.mjs", import.meta.url), "utf8"), world);
  function send(frequency: number, length: number) {
    while (length > 0) {
      const samples = new Float32Array(Math.min(length, 128));
      for (let i = 0; i < samples.length; i++)
        samples[i] =
          0.5 * Math.sin((2 * Math.PI * frequency * (i + world.currentFrame)) / sampleRate);
      expect(processor.process([[samples]])).toBe(true);
      world.currentFrame += samples.length;
      length -= samples.length;
    }
  }
  return { parts, send, world, processor };
}

function rms(parts: Part[]) {
  let power = 0;
  let count = 0;
  for (const { pcm } of parts) {
    const samples = new DataView(pcm);
    for (let i = 0; i < pcm.byteLength; i += 2) {
      power += (samples.getInt16(i, true) / 32768) ** 2;
      count++;
    }
  }
  return Math.sqrt(power / count);
}

test.each([16000, 44100, 48000, 96000])(
  "the actual partner worklet converts %i Hz to aligned 16 kHz mono",
  (rate) => {
    const { send, parts, processor } = simulate(rate);
    send(440, rate);
    processor.port.onmessage();
    expect(parts).toHaveLength(25);
    expect(parts.every(({ pcm, atMs }, i) => pcm.byteLength === 1280 && atMs === 40 * i)).toBe(
      true,
    );
    expect(rms(parts)).toBeCloseTo(0.3535, 2);
    expect(processor.process([])).toBe(false);
  },
);

test("the resampler suppresses frequencies above the archive Nyquist limit", () => {
  const { send, parts } = simulate(48000);
  send(12000, 48000);
  expect(rms(parts)).toBeLessThan(0.01);
});

test("a disconnect flushes the partial last block and retains the gap before a new source", () => {
  const { send, parts, processor, world } = simulate(48000);
  send(620, 1620);
  processor.process([]);
  world.currentFrame = 48000;
  send(440, 480);
  processor.port.onmessage();
  expect(parts.map(({ atMs, pcm }) => [atMs, pcm.byteLength / 32])).toEqual([
    [0, 34],
    [1000, 10],
  ]);
});

afterEach(() => vi.unstubAllGlobals());
async function tap(elapsed = () => 0) {
  const events = {
    caption: vi.fn(),
    level: vi.fn(),
    gap: vi.fn(),
    chunk: vi.fn<(chunk: LiveChunk) => void>(),
    video: vi.fn(),
    error: vi.fn(),
    speaking: vi.fn(),
    partnerAudio: vi.fn(),
  };
  const pcm = new Int16Array(640).fill(2200).buffer;
  const port = {
    onmessage: (_event: { data: Part | { done: boolean } }) => {},
    postMessage() {
      this.onmessage({ data: { pcm, atMs: 1400 } });
      this.onmessage({ data: { done: true } });
    },
    close: vi.fn(),
  };
  vi.stubGlobal(
    "AudioWorkletNode",
    class {
      port = port;
      connect() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("MediaStream", class {});
  vi.stubGlobal(
    "Audio",
    class {
      async play() {}
      pause() {}
    },
  );
  const context = {
    currentTime: 1.25,
    audioWorklet: { addModule: async () => {} },
    createMediaStreamSource: () => ({ connect: vi.fn(), disconnect: vi.fn() }),
  } as unknown as AudioContext;
  const partner = new Partner(context, events, events.error);
  await partner.prepare();
  partner.attach({ kind: "audio" } as MediaStreamTrack);
  partner.start(elapsed);
  return { partner, events, port, context, pcm };
}

test("the partner tap clips media at both ends of the call, independent of message arrival", async () => {
  const { partner, events, port, pcm } = await tap();
  port.onmessage({ data: { pcm, atMs: 1240 } });
  port.onmessage({ data: { pcm, atMs: 1280 } });
  const click = new Int16Array(640);
  click[22] = 30000;
  port.onmessage({ data: { pcm: click.buffer, atMs: 1320 } });
  port.onmessage({ data: { pcm: new Int16Array(640).fill(70).buffer, atMs: 1360 } });
  await partner.stop(155);
  expect(
    events.chunk.mock.calls.map(([chunk]) => [
      chunk.atMs,
      chunk.durationMs,
      atob(chunk.data).length,
    ]),
  ).toEqual([
    [0, 30, 960],
    [30, 40, 1280],
    [70, 40, 1280],
    [110, 40, 1280],
    [150, 5, 160],
  ]);
  expect(events.partnerAudio.mock.calls).toEqual([
    [0, 30],
    [30, 70],
    [150, 155],
  ]);
  expect(events.speaking.mock.calls).toEqual([[true], [false]]);
  expect(events.gap).not.toHaveBeenCalled();
  expect(port.close).toHaveBeenCalledOnce();
});

test("an audio block spanning an OS suspension lands on both sides of the actual gap", async () => {
  let elapsed = 0;
  const { partner, events, port, context, pcm } = await tap(() => elapsed);
  const state = (state: AudioContextState, currentTime: number) => {
    Object.assign(context, { state, currentTime });
    context.onstatechange?.(new Event("statechange"));
  };
  port.onmessage({ data: { pcm, atMs: 1250 } });
  elapsed = 55;
  state("suspended", 1.305);
  elapsed = 1855;
  state("running", 1.305);
  port.onmessage({ data: { pcm, atMs: 1290 } });
  port.onmessage({ data: { pcm, atMs: 1330 } });
  await partner.stop(1920);
  expect(events.chunk.mock.calls.map(([c]) => [c.atMs, c.durationMs])).toEqual([
    [0, 40],
    [40, 15],
    [1855, 25],
    [1880, 40],
  ]);
  expect(events.gap.mock.calls).toEqual([
    [{ track: "partner", startMs: 55, endMs: 1855, reason: "playback" }],
  ]);
  expect(context.onstatechange).toBeNull();
});
