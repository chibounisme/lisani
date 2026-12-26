import { invoke } from "@tauri-apps/api/core";
import { afterEach, expect, test, vi } from "vitest";
import type { ClipStream } from "./media";
import { Microphone } from "./microphone";
import type { LiveChunk } from "./session";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

test("a poll and native stop racing on mute save all samples in order without sending after mute", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("document", { hidden: false, hasFocus: () => true });
  vi.stubGlobal("navigator", { onLine: true });
  const input = { push: vi.fn(), stop: vi.fn() };
  const stream = { feed: () => input } as unknown as ClipStream;
  const events = {
    caption: vi.fn(),
    chunk: vi.fn<(part: LiveChunk) => void>(),
    inputStarted: vi.fn(),
    error: vi.fn(),
    level: vi.fn(),
    gap: vi.fn(),
    video: vi.fn(),
  };
  let now = 100;
  let release!: () => void;
  const pcm = (sample: string, ms = 20) => btoa(sample.repeat(32 * ms));
  const mic = new Microphone(10, stream, () => now, events, vi.fn());
  vi.mocked(invoke)
    .mockImplementationOnce(async () => {
      now = 200;
      return "synthetic";
    })
    .mockResolvedValueOnce({ recordingId: 2 })
    .mockImplementationOnce(async () => {
      now += 40;
      return { recordingId: 2, analyzedMs: 20, capturedMs: 100, live: { audio: pcm("a") } };
    })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () =>
            resolve({ recordingId: 2, analyzedMs: 40, capturedMs: 120, live: { audio: pcm("b") } });
        }),
    )
    .mockResolvedValueOnce({ audio: pcm("c", 4) });
  await mic.start(null);
  expect(mic.offset).toBe(120);
  mic.reference({ track: "partner", atMs: 135, durationMs: 40, data: pcm("p", 40) });
  mic.reference({ track: "you", atMs: 150, durationMs: 20, data: pcm("m") });
  mic.reference({ track: "camera", atMs: 155, durationMs: 1, data: "image" });
  now += 20;
  await vi.advanceTimersByTimeAsync(20);
  expect(invoke).toHaveBeenLastCalledWith("meter", {
    liveId: 10,
    recordingId: 2,
    confirmed: true,
    playback: [{ atMs: 15, data: pcm("p", 40) }],
  });
  mic.reference({ track: "partner", atMs: 175, durationMs: 20, data: pcm("q") });
  const stopped = mic.stop();
  expect(input.stop).toHaveBeenCalledOnce();
  expect(invoke).toHaveBeenLastCalledWith("stop_live_input", {
    liveId: 10,
    recordingId: 2,
    playback: [{ atMs: 55, data: pcm("q") }],
  });
  release();
  await stopped;
  expect(
    events.chunk.mock.calls.map(([part]) => [part.atMs, part.durationMs, atob(part.data)[0]]),
  ).toEqual([
    [120, 20, "a"],
    [140, 20, "b"],
    [160, 4, "c"],
  ]);
  expect(mic.recordedMs).toBe(44);
  expect(input.push).toHaveBeenCalledTimes(1);
  expect(events.inputStarted.mock.calls).toEqual([[120]]);
  expect(events.inputStarted).toHaveBeenCalledBefore(events.level);
  expect(events.level).toHaveBeenCalledTimes(1);
  expect(events.gap).not.toHaveBeenCalled();
});

test("an advancing meter without PCM pauses before it silently loses more speech", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("document", { hidden: false, hasFocus: () => true });
  vi.stubGlobal("navigator", { onLine: true });
  const input = { push: vi.fn(), stop: vi.fn() };
  const stream = { feed: () => input } as unknown as ClipStream;
  const events = {
    caption: vi.fn(),
    chunk: vi.fn(),
    inputStarted: vi.fn(),
    error: vi.fn(),
    level: vi.fn(),
    gap: vi.fn(),
    video: vi.fn(),
  };
  const pause = vi.fn();
  const mic = new Microphone(10, stream, () => Math.round(performance.now()), events, pause);
  vi.mocked(invoke).mockImplementation(async (command) => {
    if (command === "start_recording") return "ok";
    if (command === "stop_live_input") return { audio: "" };
    if (command !== "meter") throw new Error(command);
    return { recordingId: 1, analyzedMs: Math.round(performance.now()), live: { audio: "" } };
  });
  await mic.start(null);
  await vi.advanceTimersByTimeAsync(500);
  expect(pause).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(50);
  expect(pause).toHaveBeenCalledOnce();
  expect(events.chunk).not.toHaveBeenCalled();
  expect(events.inputStarted).not.toHaveBeenCalled();
  expect(events.gap).toHaveBeenCalledWith({
    track: "you",
    reason: "input",
    startMs: 0,
    endMs: 520,
  });
  await mic.stop();
});

test.each(["blur", "interrupted", "output"] as const)(
  "the first packet after unmute cannot lift the privacy mask on %s",
  async (failure) => {
    vi.stubGlobal("document", { hidden: false, hasFocus: () => true });
    vi.stubGlobal("navigator", { onLine: true });
    const input = {
      push() {
        if (failure === "output") throw new Error("Audio stalled");
      },
      stop: vi.fn(),
    };
    const stream = { feed: () => input } as unknown as ClipStream;
    const events = {
      caption: vi.fn(),
      chunk: vi.fn(),
      inputStarted: vi.fn(),
      error: vi.fn(),
      level: vi.fn(),
      gap: vi.fn(),
      video: vi.fn(),
    };
    const mic = new Microphone(10, stream, () => 300, events, vi.fn());
    vi.mocked(invoke)
      .mockResolvedValueOnce("synthetic")
      .mockResolvedValueOnce({ recordingId: 2 })
      .mockImplementationOnce(async () => {
        if (failure === "blur") vi.stubGlobal("document", { hidden: true });
        return {
          recordingId: 2,
          analyzedMs: 20,
          capturedMs: 100,
          interrupted: failure === "interrupted",
          live: { audio: btoa("a".repeat(640)) },
        };
      })
      .mockResolvedValueOnce({ audio: "" });
    await expect(mic.start(null)).rejects.toBeDefined();
    expect(events.inputStarted).not.toHaveBeenCalled();
    expect(events.level).not.toHaveBeenCalled();
    expect(input.stop).toHaveBeenCalledOnce();
  },
);

test.each(["fresh", "late", "lagging"])(
  "a slow poll with %s audio during camera startup",
  async (kind) => {
    vi.useFakeTimers();
    vi.stubGlobal("document", { hidden: false, hasFocus: () => true });
    vi.stubGlobal("navigator", { onLine: true });
    let now = 0;
    const input = { push: vi.fn(), stop: vi.fn() };
    const stream = { feed: () => input } as unknown as ClipStream;
    const events = {
      caption: vi.fn(),
      chunk: vi.fn(),
      level: vi.fn(),
      error: vi.fn(),
      gap: vi.fn(),
      video: vi.fn(),
    };
    const pause = vi.fn();
    const mic = new Microphone(5, stream, () => now, events, pause);
    const audio = (ms: number) => ({ audio: btoa("a".repeat(ms * 32)) });
    vi.mocked(invoke)
      .mockResolvedValueOnce("ok")
      .mockResolvedValueOnce({ recordingId: 1 })
      .mockResolvedValueOnce({ recordingId: 1, capturedMs: 0, analyzedMs: 0, live: audio(0) })
      .mockImplementationOnce(async () => {
        now = 540;
        const capturedMs = kind === "late" ? 40 : 540;
        const analyzedMs = kind === "fresh" ? 440 : 40;
        return { recordingId: 1, analyzedMs, capturedMs, live: audio(analyzedMs) };
      })
      .mockResolvedValueOnce(audio(0));
    await mic.start(null);
    await vi.advanceTimersByTimeAsync(20);
    expect(pause).toHaveBeenCalledTimes(kind === "fresh" ? 0 : 1);
    expect(input.push).toHaveBeenCalledTimes(kind === "fresh" ? 2 : 1);
    await mic.stop();
  },
);
