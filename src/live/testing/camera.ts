import { invoke } from "@tauri-apps/api/core";
import { afterEach, vi } from "vitest";
import { Camera } from "../camera";

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

export function packet(atMs: number) {
  const data = Uint8Array.of(0, 0, 0, 0, 255, 216, 5, 255, 217);
  new DataView(data.buffer).setUint32(0, atMs, true);
  return data.buffer;
}

export function cameraFixture(decode = async () => {}, refresh = 60) {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (paint: FrameRequestCallback) => {
    const now = performance.now();
    const tick = Math.floor(((now + 0.5) * refresh) / 1000) + 1;
    return setTimeout(() => paint(performance.now()), Math.round((tick * 1000) / refresh) - now);
  });
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  const close = vi.fn();
  vi.stubGlobal("createImageBitmap", async () => {
    await decode();
    return { width: 640, height: 480, close };
  });
  const track = { stop: vi.fn() };
  const brush = { clearRect: vi.fn(), drawImage: vi.fn() };
  const captureStream = vi.fn(() => ({ getVideoTracks: () => [track] }));
  const canvas = {
    width: 640,
    height: 480,
    isConnected: true,
    getContext: () => brush,
    captureStream,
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
    videoDelayed: vi.fn(),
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
    if (cmd === "camera_frame") return packet(Math.round(performance.now()));
    throw new Error(cmd);
  });
  return { camera, events, sharing, brush, track, canvas, sender, captureStream, close };
}
