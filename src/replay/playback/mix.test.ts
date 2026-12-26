import { afterEach, expect, it, vi } from "vitest";
import { readMedia } from "../../records/archive";
import type { Chunk, Take } from "../../records/call";
import { samples } from "../../records/pcm";
import { type Recording, readMix } from "./mix";
import { cameraFrame } from "./Preview";
import { readPeaks } from "./peaks";

vi.mock("../../records/archive", () => ({ readMedia: vi.fn() }));
afterEach(() => vi.resetAllMocks());

const recording: Recording = {
  id: "call",
  ranges: { you: [[0, 10]], partner: [[0, 10]], camera: [] },
  gaps: [],
  measures: [],
};
const chunk = (track: Chunk["track"], atMs: number, durationMs: number, value = 0): Chunk => {
  const bytes = Buffer.alloc(durationMs * 32);
  for (let i = 0; i < bytes.length; i += 2) bytes.writeInt16LE(value, i);
  return { track, atMs, durationMs, data: bytes.toString("base64") };
};

it("reads signed PCM16 samples across a seek, including both ends and sub-millisecond tails", async () => {
  const first = chunk("you", 0, 10, -32768);
  const next = chunk("you", 10, 4, 32767);
  const short = {
    ...next,
    data: Buffer.from(next.data, "base64").subarray(0, -6).toString("base64"),
  };
  const { data, ranges } = samples([short, first], 8, 14, "you");
  expect(data.length).toBe(6 * 16);
  expect(ranges).toEqual([[8, 14]]);
  expect(data[0]).toBe(-1);
  expect(data[31]).toBe(-1);
  expect(data[32]).toBe(32767 / 32768);
  expect(data.at(-4)).toBe(32767 / 32768);
  expect(data.at(-3)).toBe(0);
  vi.mocked(readMedia).mockResolvedValue([short, first]);
  const peaks = await readPeaks("call", 8, 14, "you", 3, new AbortController().signal);
  expect(readMedia).toHaveBeenCalledWith("call", 8, 14, "you", true);
  expect(peaks).toEqual([1, 32767 / 32768, 32767 / 32768]);
});

it("ignores wrong tracks, malformed bytes and impossible intervals without losing intact blocks", () => {
  const broken = chunk("you", 4, 3, 2200);
  const { data, ranges } = samples(
    [
      chunk("partner", 0, 10, 2250),
      chunk("retry-take", 0, 10, 2250),
      chunk("camera", 0, 10, 2250),
      chunk("you", 0, 4, -16384),
      { ...broken, data: "not a recording" },
      { ...broken, data: "AQI=" },
      { ...broken, data: "AQ==" },
      { ...broken, durationMs: NaN },
      { ...broken, atMs: 4.5 },
      chunk("you", 7, 3, 16384),
    ],
    0,
    10,
    "you",
  );
  expect(ranges).toEqual([
    [0, 4],
    [7, 10],
  ]);
  expect(data[0]).toBe(-0.5);
  expect(data[4 * 16]).toBe(0);
  expect(data[7 * 16 - 1]).toBe(0);
  expect(data[7 * 16]).toBe(0.5);
  expect(() => samples([], 1, 0, "you")).toThrow(RangeError);
  expect(() => samples([], 0, 9_000_000, "you")).toThrow(RangeError);
});

it("replays simultaneous voices on a common sample clock without overrunning output", async () => {
  vi.mocked(readMedia).mockImplementation(async (_id, _a, _b, track) => {
    if (track === "you") return [chunk(track, 0, 5, 20000), chunk(track, 5, 5, -10000)];
    return [chunk("partner", 0, 10, 20000)];
  });
  const { data, gaps, failed } = await readMix(recording, [2, 9]);
  expect(vi.mocked(readMedia).mock.calls).toEqual([
    ["call", 2, 9, "you", true],
    ["call", 2, 9, "partner"],
  ]);
  expect(gaps).toEqual([]);
  expect(failed).toBe(false);
  expect(data.length).toBe(7 * 16);
  expect(data[47]).toBe(1);
  expect(data[48]).toBe(10000 / 32768);
});

it.each(["you", "partner"] as const)(
  "keeps the healthy track when %s cannot be read",
  async (bad) => {
    vi.mocked(readMedia).mockImplementation(async (_id, _a, _b, track) => {
      if (track === bad) throw new Error("Damaged");
      return [chunk(bad === "you" ? "partner" : "you", 0, 10, 8192)];
    });
    const result = await readMix(recording, [2, 8]);
    expect(result.failed).toBe(false);
    expect(result.data.every((s) => s === 0.25)).toBe(true);
    expect(result.gaps).toEqual([{ track: bad, startMs: 2, endMs: 8 }]);
  },
);

it("reports exactly the missing intervals, keeps recorded silence, and masks explicit mutes", async () => {
  vi.mocked(readMedia).mockImplementation(async (_id, _a, _b, track) => {
    if (track === "you") return [chunk("you", 0, 10, 1000)];
    return [chunk("partner", 0, 2), chunk("partner", 6, 4)];
  });
  const call: Recording = { ...recording, measures: [{ kind: "mute", startMs: 3, endMs: 7 }] };
  const { gaps, data } = await readMix(call, [0, 10]);
  expect(gaps).toEqual([{ track: "partner", startMs: 2, endMs: 6 }]);
  expect(data[47]).not.toBe(0);
  expect(data[48]).toBe(0);
  expect(data[111]).toBe(0);
  expect(data[112]).not.toBe(0);
  const silent = await readMix(call, [6, 7]);
  expect(silent.gaps).toEqual([]);
  expect(silent.failed).toBe(false);
  expect(silent.data.every((s) => s === 0)).toBe(true);
});

it("keeps intentional gaps on the clock without claiming that muted audio went missing", async () => {
  const call: Recording = {
    ...recording,
    ranges: { you: [[0, 10]], partner: [[0, 2]], camera: [] },
    measures: [{ kind: "mute", startMs: 2, endMs: 10 }],
  };
  const result = await readMix(call, [2, 10]);
  expect(readMedia).not.toHaveBeenCalled();
  expect(result.failed).toBe(false);
  expect(result.gaps).toEqual([]);
  expect(result.data).toEqual(new Float32Array(8 * 16));
});

it("fails on empty reads inside expected coverage and never fetches camera or retry data", async () => {
  vi.mocked(readMedia).mockResolvedValue([]);
  const result = await readMix(recording, [1, 9]);
  expect(result.failed).toBe(true);
  expect(result.gaps).toEqual(["you", "partner"].map((track) => ({ track, startMs: 1, endMs: 9 })));
  expect(vi.mocked(readMedia).mock.calls.map((args) => args[3])).toEqual(["you", "partner"]);
});

it("refuses impossible intervals before reading the archive or allocating a buffer", async () => {
  await expect(readMix(recording, [10, 20.7])).rejects.toThrow(RangeError);
  await expect(readMix(recording, [10, 10])).rejects.toThrow(RangeError);
  await expect(readMix(recording, [0, 2_000_000_000])).rejects.toThrow(RangeError);
  expect(readMedia).not.toHaveBeenCalled();
});

it("handles unordered and overlapping metadata once and ignores invalid spans", async () => {
  const call: Recording = {
    ...recording,
    ranges: {
      you: [
        [3, 7],
        [0, 6],
        [6, 1],
        [0, 4],
        [7.2, 10],
        [-1, 9],
      ],
      partner: [],
      camera: [],
    },
  };
  vi.mocked(readMedia).mockResolvedValue([chunk("you", 0, 10, 8192)]);
  const result = await readMix(call, [0, 10]);
  expect(result.gaps).toEqual([]);
  expect(result.data.slice(0, 7 * 16).every((v) => v === 0.25)).toBe(true);
  expect(result.data.slice(7 * 16).every((v) => v === 0)).toBe(true);
});

it("separates known losses from muted intervals, camera loss and overlapping disconnect events", async () => {
  const call: Recording = {
    ...recording,
    ranges: {
      you: [
        [0, 4],
        [7, 10],
      ],
      partner: [[0, 10]],
      camera: [],
    },
    gaps: [
      { track: "you", startMs: 2, endMs: 7, reason: "input" },
      { track: "partner", startMs: 9, endMs: 10, reason: "disconnect" },
      { track: "camera", startMs: 1, endMs: 10, reason: "camera" },
    ],
    measures: [{ kind: "mute", startMs: 6, endMs: 7 }],
  };
  vi.mocked(readMedia).mockResolvedValue([chunk("you", 0, 10), chunk("partner", 0, 10)]);
  const expected = [{ track: "you", startMs: 4, endMs: 6 }];
  expect((await readMix(call, [0, 10])).gaps).toEqual(expected);
  expect((await readMix(call, [0, 4])).gaps).toEqual([]);
  expect((await readMix(call, [4, 5])).gaps).toEqual(expected);
});

it("a private comparison uses only its own recording, timeline, and gaps", async () => {
  const take: Take = {
    track: "retry-1",
    startMs: 100,
    endMs: 200,
    durationMs: 10,
    createdMs: 2000,
  };
  vi.mocked(readMedia).mockResolvedValue([chunk(take.track, 0, 10, 500)]);
  const call: Recording = {
    ...recording,
    gaps: [{ track: "you", startMs: 0, endMs: 12, reason: "input" }],
  };
  const result = await readMix(call, [0, 10], take);
  expect(vi.mocked(readMedia).mock.calls).toEqual([["call", 0, 10, "retry-1"]]);
  expect(result.gaps).toEqual([]);
  expect(result.data.at(-1)).toBe(500 / 32768);
});

it("camera frames never come from the future, an earlier camera interval, or an unrelated track", () => {
  const list = [chunk("camera", 80, 0), chunk("you", 90, 1), chunk("camera", 140, 0)];
  expect(cameraFrame(list, 120, 30)).toEqual(list[0]);
  expect(cameraFrame(list, 120, 110)).toBeUndefined();
  expect(cameraFrame(list, 140, 110)).toEqual(list[2]);
  expect(cameraFrame(list, 450, 110)).toBeUndefined();
});

it("draws a long turn across multiple reads, leaving missing parts blank and preserving silence", async () => {
  vi.mocked(readMedia)
    .mockResolvedValueOnce([chunk("you", 2, 5)])
    .mockRejectedValueOnce(new Error("missing"))
    .mockResolvedValueOnce([chunk("you", 240_002, 5, -8192)]);
  const peaks = await readPeaks("call", 2, 240_008, "you", 3, new AbortController().signal);
  expect(peaks).toEqual([0, -1, 0.25]);
});

it("stops reading additional waveform windows when the user leaves the moment", async () => {
  const pending = new AbortController();
  vi.mocked(readMedia).mockResolvedValue([]);
  const peaks = readPeaks("call", 0, 390_000, "you", 3, pending.signal);
  pending.abort();
  expect(await peaks).toEqual([]);
  expect(readMedia).toHaveBeenCalledOnce();
});
