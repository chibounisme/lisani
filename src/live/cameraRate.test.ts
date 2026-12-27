import { invoke } from "@tauri-apps/api/core";
import { expect, test, vi } from "vitest";
import { cameraFixture, packet } from "./testing/camera";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

test.each([
  [30, 60],
  [60, 60],
  [60, 90],
  [60, 120],
])(
  "a %i fps camera on a %i Hz display keeps its rate without extra uploads or saves",
  async (rate, refresh) => {
    const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
    const { camera, canvas, brush, events, captureStream, close } = cameraFixture(
      () => delay(3),
      refresh,
    );
    let last = -1;
    vi.mocked(invoke).mockImplementation(async (cmd) => {
      if (cmd !== "camera_frame") return true;
      const tick = Math.floor(((performance.now() + 0.5) * rate) / 1000);
      await delay(3);
      if (last === tick) return new ArrayBuffer(0);
      last = tick;
      return packet(Math.round((tick * 1000) / rate));
    });
    const active = camera.start(canvas, 1, () => 0);
    await vi.advanceTimersByTimeAsync(999);
    expect(await active).toBe(true);
    expect(brush.drawImage).toHaveBeenCalledTimes(rate);
    expect(close).toHaveBeenCalledTimes(rate);
    expect(vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === "camera_frame")).toHaveLength(60);
    const times = events.chunk.mock.calls.map(([chunk]) => chunk.atMs);
    await camera.stop();
    const saved = rate === 30 ? 10 : 12;
    expect(times).toEqual(Array.from({ length: saved }, (_, i) => Math.round((i * 1000) / saved)));
    expect(captureStream).toHaveBeenCalledExactlyOnceWith(12.5);
    expect(vi.getTimerCount()).toBe(0);
  },
);

test("a stuck decode cannot queue more frames or paint over the next camera", async () => {
  let finish!: () => void;
  let pending = false;
  const { camera, canvas, brush, events, close } = cameraFixture(async () => {
    if (pending)
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
  });
  expect(await camera.start(canvas, 1, () => 0)).toBe(true);
  pending = true;
  await vi.advanceTimersByTimeAsync(620);
  expect(vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === "camera_frame")).toHaveLength(2);
  expect(brush.drawImage).toHaveBeenCalledOnce();
  await camera.stop();
  pending = false;
  expect(await camera.start(canvas, 2, () => 0)).toBe(true);
  finish();
  await vi.advanceTimersByTimeAsync(1);
  expect(brush.drawImage).toHaveBeenCalledTimes(2);
  expect(close).toHaveBeenCalledTimes(3);
  expect(events.chunk.mock.calls.map(([part]) => part.atMs)).toEqual([0, 620]);
  await camera.stop();
});

test("one unreadable image does not close the camera, repeated failures still time out", async () => {
  let readable = true;
  const { camera, canvas, brush, events, track } = cameraFixture(async () => {
    if (!readable) throw new DOMException("Invalid image", "InvalidStateError");
  });
  expect(await camera.start(canvas, 1, () => 0)).toBe(true);
  readable = false;
  await vi.advanceTimersByTimeAsync(20);
  readable = true;
  await vi.advanceTimersByTimeAsync(80);
  expect(brush.drawImage).toHaveBeenCalledTimes(6);
  expect(events.gap).not.toHaveBeenCalled();
  expect(track.stop).not.toHaveBeenCalled();
  readable = false;
  await vi.advanceTimersByTimeAsync(3100);
  expect(track.stop).toHaveBeenCalledOnce();
  expect(events.gap).toHaveBeenCalledExactlyOnceWith({
    track: "camera",
    startMs: 84,
    endMs: 3200,
    reason: "camera",
  });
  expect(events.error).not.toHaveBeenCalled();
  await camera.stop();
});

test("duplicate and old frames do not extend coverage or hide the last valid saved frame", async () => {
  const { camera, canvas, events, brush } = cameraFixture();
  expect(await camera.start(canvas, 1, () => 100)).toBe(true);
  const values = [20, 20, 12, 530];
  vi.mocked(invoke).mockImplementation(async () => {
    const next = values.shift();
    return next === undefined ? [] : [...new Uint8Array(packet(next))];
  });
  await vi.advanceTimersByTimeAsync(150);
  expect(brush.drawImage).toHaveBeenCalledTimes(3);
  expect(events.chunk.mock.calls.map(([part]) => part.atMs)).toEqual([100, 630]);
  expect(events.gap).toHaveBeenCalledExactlyOnceWith({
    track: "camera",
    reason: "frames",
    startMs: 101,
    endMs: 630,
  });
  await camera.stop();
});
