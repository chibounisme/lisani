import { invoke } from "@tauri-apps/api/core";
import { expect, test, vi } from "vitest";
import { cameraFixture } from "./testing/camera";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

test("one visible preview and the outgoing media use the same frames on the microphone clock", async () => {
  const { camera, events, track, canvas, sender, brush, sharing } = cameraFixture();
  expect(await camera.start(canvas, 12, () => 100)).toBe(true);
  await vi.advanceTimersByTimeAsync(83);
  expect(brush.drawImage).toHaveBeenCalledTimes(6);
  expect(sharing).toHaveBeenCalledWith(true);
  expect(events.chunk.mock.calls.map(([part]) => part.atMs)).toEqual([100, 183]);
  expect(events.chunk).toHaveBeenLastCalledWith({
    track: "camera",
    atMs: 183,
    durationMs: 0,
    data: "/9gF/9k=",
  });
  expect(sender.replaceTrack).toHaveBeenCalledWith(track);
  await camera.stop();
  expect(sharing).toHaveBeenLastCalledWith(false);
  expect(track.stop).toHaveBeenCalledOnce();
  expect(sender.replaceTrack).toHaveBeenLastCalledWith(null);
  expect(brush.clearRect).toHaveBeenCalledWith(0, 0, 640, 480);
  expect(invoke).toHaveBeenLastCalledWith("camera_access", {
    id: 9,
    recordingId: 12,
    attempt: 1,
    confirmed: false,
  });
  expect(camera.durationMs).toBe(83);
});

test.each(["permission", "decode"])(
  "stopping while waiting on %s can't revive sharing",
  async (phase) => {
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const { camera, canvas, events, sender, close } = cameraFixture(() => pending);
    if (phase === "permission")
      vi.mocked(invoke).mockImplementationOnce(() => pending.then(() => true));
    const opened = camera.start(canvas, 12, () => 10);
    await vi.advanceTimersByTimeAsync(1);
    await camera.stop();
    expect(await opened).toBe(false);
    finish();
    await vi.advanceTimersByTimeAsync(100);
    expect(events.video).not.toHaveBeenCalledWith(true);
    expect(events.chunk).not.toHaveBeenCalled();
    expect(sender.replaceTrack).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(phase === "decode" ? 1 : 0);
  },
);

test.each(["stalled", "detached", "disconnect"])(
  "a %s camera reports its own gap and leaves audio alone",
  async (reason) => {
    const { camera, events, canvas, track } = cameraFixture();
    expect(await camera.start(canvas, 1, () => 0)).toBe(true);
    if (reason === "stalled") vi.mocked(invoke).mockResolvedValue(new ArrayBuffer(0));
    if (reason === "detached") Object.defineProperty(canvas, "isConnected", { value: false });
    if (reason === "disconnect") vi.mocked(invoke).mockRejectedValueOnce("unavailable");
    await vi.advanceTimersByTimeAsync(4500);
    expect(track.stop).toHaveBeenCalledOnce();
    expect(events.gap).toHaveBeenCalledWith(
      expect.objectContaining({ track: "camera", reason: "camera" }),
    );
    expect(events.video).toHaveBeenLastCalledWith(false);
    expect(events.error).not.toHaveBeenCalled();
  },
);

test("a slow first camera frame is still shown before the sender attaches", async () => {
  const { camera, canvas, sender, events, brush } = cameraFixture();
  let attach!: () => void;
  sender.replaceTrack.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        attach = resolve;
      }),
  );
  const regular = vi.mocked(invoke).getMockImplementation();
  vi.mocked(invoke).mockImplementation((cmd, args) => {
    if (cmd === "camera_frame" && performance.now() < 3850)
      return Promise.resolve(new ArrayBuffer(0));
    if (!regular) throw new Error(cmd);
    return regular(cmd, args);
  });
  const opened = camera.start(canvas, 1, () => 0);
  await vi.advanceTimersByTimeAsync(4100);
  expect(brush.drawImage).toHaveBeenCalled();
  expect(events.video).toHaveBeenCalledWith(true);
  expect(events.gap).not.toHaveBeenCalled();
  attach();
  expect(await opened).toBe(true);
  await camera.stop();
});

test("a stuck native start times out without taking the call with it", async () => {
  const { camera, canvas, events } = cameraFixture();
  vi.mocked(invoke).mockImplementationOnce(() => new Promise(() => {}));
  const opened = camera.start(canvas, 1, () => 0);
  await vi.advanceTimersByTimeAsync(12500);
  expect(events.video).toHaveBeenCalledWith(false);
  expect(await opened).toBe(false);
  expect(events.error).not.toHaveBeenCalled();
  expect(invoke).toHaveBeenLastCalledWith("camera_access", {
    id: 9,
    recordingId: 1,
    attempt: 1,
    confirmed: false,
  });
});

test("camera shutdown survives a closed sender and releases the native device", async () => {
  const { camera, canvas, sender, track, events } = cameraFixture();
  expect(await camera.start(canvas, 1, () => 0)).toBe(true);
  sender.replaceTrack.mockImplementationOnce(() => {
    throw new Error("peer closed");
  });
  await camera.stop();
  expect(track.stop).toHaveBeenCalledOnce();
  expect(events.video).toHaveBeenLastCalledWith(false);
  expect(invoke).toHaveBeenLastCalledWith("camera_access", {
    id: 9,
    recordingId: 1,
    attempt: 1,
    confirmed: false,
  });
});

test("a camera that never delivers a frame stops with an explicit gap", async () => {
  const { camera, canvas, events } = cameraFixture();
  const opened = camera.start(canvas, 1, () => undefined);
  await vi.advanceTimersByTimeAsync(9000);
  expect(await opened).toBe(false);
  expect(events.video).not.toHaveBeenCalledWith(true);
  expect(events.gap).toHaveBeenCalledWith(
    expect.objectContaining({ reason: "camera", track: "camera", startMs: 100 }),
  );
});

test("the first video packets can be delayed while the encoder warms up", async () => {
  const { camera, canvas, events, sender } = cameraFixture();
  sender.getStats = async () => [
    { type: "outbound-rtp", framesEncoded: Math.max(0, performance.now() - 4200) },
  ];
  expect(await camera.start(canvas, 1, () => 0)).toBe(true);
  await vi.advanceTimersByTimeAsync(9000);
  expect(events.gap).not.toHaveBeenCalled();
  expect(events.video).toHaveBeenLastCalledWith(true);
  await camera.stop();
});

test("a stalled sender keeps a moving preview and replay, then clears its warning", async () => {
  const { camera, canvas, events, sender, sharing, track } = cameraFixture();
  let frames = 0;
  sender.getStats = async () => [{ type: "outbound-rtp", framesEncoded: frames }];
  expect(await camera.start(canvas, 1, () => 0)).toBe(true);
  await vi.advanceTimersByTimeAsync(9500);
  expect(events.videoDelayed).toHaveBeenLastCalledWith(true);
  expect(events.video).toHaveBeenLastCalledWith(true);
  expect(events.chunk.mock.calls.at(-1)?.[0].atMs).toBeGreaterThan(9400);
  expect(events.gap).not.toHaveBeenCalled();
  expect(track.stop).not.toHaveBeenCalled();
  expect(sharing).toHaveBeenLastCalledWith(false);
  frames = 10;
  await vi.advanceTimersByTimeAsync(1250);
  expect(events.videoDelayed).toHaveBeenLastCalledWith(false);
  expect(sharing).toHaveBeenLastCalledWith(true);
  await camera.stop();
});

test("neither a stuck attach nor a stuck detach can gate native shutdown or the next preview", async () => {
  const { camera, canvas, sender, events, sharing, track } = cameraFixture();
  let attach!: () => void;
  sender.replaceTrack.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        attach = resolve;
      }),
  );
  sender.replaceTrack.mockImplementationOnce(() => new Promise<void>(() => {}));
  expect(await camera.start(canvas, 1, () => 0)).toBe(true);
  await vi.advanceTimersByTimeAsync(8500);
  expect(events.videoDelayed).toHaveBeenLastCalledWith(true);
  expect(events.chunk.mock.calls.at(-1)?.[0].atMs).toBeGreaterThan(8400);
  await camera.stop();
  expect(track.stop).toHaveBeenCalledOnce();
  expect(sharing).not.toHaveBeenCalled();
  expect(await camera.start(canvas, 1, () => 0)).toBe(true);
  attach();
  await vi.advanceTimersByTimeAsync(40);
  expect(sharing.mock.calls).toEqual([[true]]);
  await camera.stop();
});
