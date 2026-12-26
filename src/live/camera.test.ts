import { invoke } from "@tauri-apps/api/core";
import { afterEach, expect, test, vi } from "vitest";
import { Camera } from "./camera";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

function cameraFixture(decode = async () => {}) {
  vi.useFakeTimers();
  vi.stubGlobal(
    "Image",
    class {
      decode = decode;
    },
  );
  const track = { stop: vi.fn() };
  const brush = { clearRect: vi.fn(), drawImage: vi.fn() };
  const canvas = {
    width: 640,
    height: 480,
    isConnected: true,
    getContext: () => brush,
    captureStream: () => ({ getVideoTracks: () => [track] }),
  } as unknown as HTMLCanvasElement;
  const sender = {
    replaceTrack: vi.fn(async () => {}),
    getStats: async () => [
      { type: "outbound-rtp", framesEncoded: brush.drawImage.mock.calls.length },
    ],
  };
  const events = {
    caption: vi.fn(),
    level: vi.fn(),
    gap: vi.fn(),
    chunk: vi.fn(),
    video: vi.fn(),
    error: vi.fn(),
  };
  const sharing = vi.fn();
  const camera = new Camera(
    9,
    sender as unknown as RTCRtpSender,
    () => 100 + Math.round(performance.now()),
    events,
    sharing,
  );
  vi.mocked(invoke).mockImplementation(async (cmd, args) => {
    if (cmd === "camera_access") return args && "confirmed" in args && args.confirmed;
    if (cmd === "camera_frame") return { atMs: Math.round(performance.now()), jpeg: "fixture" };
    throw new Error(cmd);
  });
  return { camera, events, sharing, brush, track, canvas, sender };
}

test("one visible preview and the outgoing media use the same frames on the microphone clock", async () => {
  const { camera, events, track, canvas, sender, brush, sharing } = cameraFixture();
  expect(await camera.start(canvas, 12, () => 100)).toBe(true);
  await vi.advanceTimersByTimeAsync(80);
  expect(brush.drawImage).toHaveBeenCalledTimes(3);
  expect(sharing).toHaveBeenCalledWith(true);
  expect(events.chunk.mock.calls.map(([part]) => part.atMs)).toEqual([100, 140, 180]);
  expect(events.chunk).toHaveBeenLastCalledWith({
    track: "camera",
    atMs: 180,
    durationMs: 0,
    data: "fixture",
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
    confirmed: false,
  });
  expect(camera.durationMs).toBe(80);
});

test.each(["permission", "decode"])(
  "stopping while waiting on %s can't revive sharing",
  async (phase) => {
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const { camera, canvas, events, sender } = cameraFixture(() => pending);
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
    expect(sender.replaceTrack.mock.calls).toEqual([[null]]);
  },
);

test.each(["stalled", "detached", "disconnect", "unsent"])(
  "a %s camera reports its own gap and leaves audio alone",
  async (reason) => {
    const { camera, events, canvas, sender, track } = cameraFixture();
    if (reason === "unsent")
      sender.getStats = async () => [{ type: "outbound-rtp", framesEncoded: 0 }];
    expect(await camera.start(canvas, 1, () => 0)).toBe(true);
    if (reason === "stalled") vi.mocked(invoke).mockResolvedValue(null);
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
