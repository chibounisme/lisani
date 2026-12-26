import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { deferred } from "../../../tests/support/deferred";
import { type Recording, readMix } from "./mix";
import { type Position, Transport } from "./transport";

vi.mock("./mix", () => ({ readMix: vi.fn() }));

const call: Recording = {
  id: "original",
  ranges: { you: [[0, 60000]], partner: [], camera: [] },
  measures: [],
  gaps: [],
};
const block = (ms = 5000) => ({ data: new Float32Array(16 * ms), failed: false, gaps: [] });
const gap = { track: "partner" as const, startMs: 500, endMs: 800 };

class Source {
  buffer?: { data: Float32Array };
  onended: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  connect = vi.fn();
  disconnect = vi.fn();
}
class Output {
  sources: Source[] = [];
  destination = {};
  get currentTime() {
    return Date.now() / 1000;
  }
  resume = vi.fn(async () => {});
  close = vi.fn(async () => {});
  createBuffer(channels: number, samples: number, rate: number) {
    expect(channels).toBe(1);
    expect(rate).toBe(16000);
    const data = new Float32Array(samples);
    return { data, getChannelData: () => data };
  }
  createBufferSource() {
    const source = new Source();
    this.sources.push(source);
    return source;
  }
}
function setup() {
  const output = new Output();
  vi.stubGlobal("AudioContext", function audioContext() {
    return output;
  });
  const values: Position[] = [];
  const player = new Transport((position) => values.push(position));
  return { player, output, values, last: () => values.at(-1) };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  vi.mocked(readMix).mockImplementation(async (_call, [start, end]) => block(end - start));
});
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("seeks a private take on its own clock until returning to the original line", async () => {
  const { player, last, output } = setup();
  const take = {
    track: "retry-a",
    startMs: 4000,
    endMs: 8000,
    durationMs: 1200,
    createdMs: 1,
  } as const;
  await player.play(call, [0, 1200], take);
  player.seek(525, take);
  expect(output.sources[0]?.stop).toHaveBeenCalledOnce();
  expect(last()).toEqual({ at: 525, playing: false, take });
  await player.play(call, [525, 1200], take);
  expect(readMix).toHaveBeenLastCalledWith(call, [525, 1200], take);
  await vi.advanceTimersByTimeAsync(750);
  expect(last()).toMatchObject({ at: 1200, playing: false, take });
  player.seek(take.startMs);
  expect(last()).toEqual({ at: 4000, playing: false });
});

it("plays from an exact offset and stops at the requested end", async () => {
  const { player, output, last } = setup();
  await player.play(call, [350, 535]);
  expect(output.sources[0]?.buffer?.data.length).toBe(185 * 16);
  expect(output.sources[0]?.start).toHaveBeenCalledWith(0.025);
  expect(last()).toMatchObject({ at: 350, playing: true });
  await vi.advanceTimersByTimeAsync(126);
  expect(last()).toMatchObject({ at: 451, playing: true });
  await vi.advanceTimersByTimeAsync(100);
  expect(last()).toMatchObject({ at: 535, playing: false });
  expect(vi.getTimerCount()).toBe(0);
});

it("queues continuous buffers, preserving pause time and clearing every scheduled source", async () => {
  const { player, output, last } = setup();
  const job = player.play(call, [3000, 15000]);
  await vi.advanceTimersByTimeAsync(3400);
  expect(output.sources).toHaveLength(2);
  expect(output.sources[0]?.start).toHaveBeenCalledWith(0.025);
  expect(output.sources[1]?.start).toHaveBeenCalledWith(5.025);
  expect(vi.mocked(readMix).mock.calls.map(([, range]) => range)).toEqual([
    [3000, 8000],
    [8000, 13000],
  ]);
  player.pause();
  await job;
  expect(last()).toMatchObject({ at: 6375, playing: false });
  for (const source of output.sources) {
    expect(source.stop).toHaveBeenCalledOnce();
    expect(source.disconnect).toHaveBeenCalledOnce();
    expect(source.onended).toBeNull();
  }
  expect(vi.getTimerCount()).toBe(0);
});

it("seeking stops playback and discards a pending read even after a new play starts", async () => {
  const { player, output, last } = setup();
  const pending = deferred<Awaited<ReturnType<typeof readMix>>>();
  vi.mocked(readMix).mockReturnValueOnce(pending.promise);
  const first = player.play(call, [100, 400]);
  await vi.advanceTimersByTimeAsync(10);
  player.seek(600);
  expect(last()).toEqual({ at: 600, playing: false });
  await player.play(call, [600, 1000]);
  pending.resolve({ ...block(300), failed: true, gaps: [gap] });
  await first;
  expect(output.sources).toHaveLength(1);
  expect(last()).toMatchObject({ at: 600, playing: true });
  expect(last()?.failed).toBeFalsy();
  player.seek(800);
  expect(output.sources[0]?.stop).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it("closing before the audio device is ready prevents all reads and late updates", async () => {
  const { player, values, output } = setup();
  const ready = deferred<void>();
  output.resume.mockReturnValueOnce(ready.promise);
  const started = player.play(call, [0, 5000]);
  player.close();
  ready.resolve();
  await started;
  expect(values).toHaveLength(1);
  expect(readMix).not.toHaveBeenCalled();
  expect(output.close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it("a slow next block holds the playhead and resumes at the first unheard sample", async () => {
  const { player, output, last } = setup();
  const pending = deferred<Awaited<ReturnType<typeof readMix>>>();
  vi.mocked(readMix).mockResolvedValueOnce(block()).mockReturnValueOnce(pending.promise);
  const first = player.play(call, [1000, 8000]);
  await vi.advanceTimersByTimeAsync(6200);
  expect(last()).toMatchObject({ at: 6000, playing: true });
  pending.resolve(block(2000));
  await first;
  expect(output.sources[1]?.start).toHaveBeenCalledWith(6.2);
  await vi.advanceTimersByTimeAsync(100);
  expect(last()?.at).toBeGreaterThan(6000);
  expect(last()?.at).toBeLessThanOrEqual(6100);
  await vi.advanceTimersByTimeAsync(2000);
  expect(last()).toMatchObject({ at: 8000, playing: false });
  expect(last()?.failed).toBeFalsy();
});

it("the warning is timed to the missing segment and retains the playable voice", async () => {
  const { player, last } = setup();
  vi.mocked(readMix).mockResolvedValueOnce({ ...block(1000), gaps: [gap] });
  await player.play(call, [0, 1000]);
  expect(last()?.gap).toBeUndefined();
  await vi.advanceTimersByTimeAsync(660);
  expect(last()).toMatchObject({ playing: true, gap });
  player.pause();
  expect(last()).toMatchObject({ playing: false, gap });
  player.seek(100);
  expect(last()?.gap).toBeUndefined();
});

it("no readable track stops at the current block without falsely advancing", async () => {
  const { player, output, last } = setup();
  const loss = { ...gap, startMs: 3500, endMs: 5300 };
  vi.mocked(readMix).mockResolvedValueOnce({ ...block(), gaps: [loss], failed: true });
  await player.play(call, [3000, 8000]);
  expect(output.sources).toHaveLength(0);
  expect(last()).toMatchObject({ at: 3000, playing: false, failed: true, gap: loss });
  expect(vi.getTimerCount()).toBe(0);
});

it("streams a ten minute replay without clock drift, stale warnings or fetching the entire call", async () => {
  const { player, output, last } = setup();
  vi.mocked(readMix).mockResolvedValueOnce({ ...block(), gaps: [gap] });
  const run = player.play(call, [1234, 602010]);
  await vi.advanceTimersByTimeAsync(3000);
  expect(output.sources).toHaveLength(1);
  expect(last()?.gap).toBeUndefined();
  await vi.advanceTimersByTimeAsync(598000);
  await run;
  expect(vi.mocked(readMix)).toHaveBeenCalledTimes(121);
  expect(output.sources[120]?.start).toHaveBeenCalledWith(600.025);
  expect(output.sources[120]?.buffer?.data.length).toEqual(776 * 16);
  expect(last()).toMatchObject({ at: 602010, playing: false });
  expect(vi.getTimerCount()).toBe(0);
});

it("a failed future read lets healthy buffered audio finish first", async () => {
  const { player, output, last } = setup();
  vi.mocked(readMix)
    .mockResolvedValueOnce(block())
    .mockResolvedValueOnce({ ...block(), failed: true });
  const job = player.play(call, [0, 10000]);
  await vi.advanceTimersByTimeAsync(4200);
  await job;
  expect(last()?.playing).toBe(true);
  expect(output.sources[0]?.stop).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(900);
  expect(last()).toMatchObject({ at: 5000, playing: false, failed: true });
  expect(vi.getTimerCount()).toBe(0);
});

it("device failure and invalid play intervals do not block a later retry", async () => {
  const { player, output, last } = setup();
  await player.play(call, [2, 2]);
  await player.play(call, [-1, 2]);
  await player.play(call, [NaN, 2]);
  expect(last()).toBeUndefined();
  output.resume.mockRejectedValueOnce(new Error("No output"));
  await player.play(call, [20, 200]);
  expect(last()).toMatchObject({ at: 20, playing: false, failed: true });
  await player.play(call, [20, 200]);
  expect(last()?.failed).toBeFalsy();
  expect(last()?.playing).toBe(true);
  output.sources[0]?.onended?.();
  player.close();
  expect(output.sources[0]?.disconnect).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
