import { afterEach, expect, test, vi } from "vitest";
import { Feed } from "./feed";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function camera(decode = async () => {}) {
  vi.stubGlobal(
    "Image",
    class {
      decode = decode;
    },
  );
  const track = { stop: vi.fn() };
  const drawImage = vi.fn();
  const clearRect = vi.fn();
  const canvas = {
    width: 320,
    height: 240,
    captureStream: () => ({ getVideoTracks: () => [track] }),
    getContext: () => ({ drawImage, clearRect }),
  };
  const sender = {
    replaceTrack: vi.fn(async () => {}),
    getStats: async () => [{ type: "outbound-rtp", framesEncoded: drawImage.mock.calls.length }],
  };
  const enqueue = vi.fn();
  const context = {
    state: "running",
    currentTime: 0,
    createBuffer: () => ({ getChannelData: () => new Float32Array(1), duration: 1 / 16000 }),
    createBufferSource: () => ({ start: enqueue, connect: vi.fn(), disconnect: vi.fn() }),
  };
  const ready = vi.fn();
  const feed = new Feed(context as unknown as AudioContext, {} as MediaStreamAudioDestinationNode, {
    canvas: canvas as unknown as HTMLCanvasElement,
    sender: sender as unknown as RTCRtpSender,
    ready,
  });
  return { feed, track, sender, drawImage, clearRect, ready, enqueue };
}

const frame = { atMs: 100, jpeg: "fixture" };

test("a single live camera keeps drawing and verifies only frames from each answer", async () => {
  vi.useFakeTimers();
  const { feed, sender, ready, drawImage } = camera();
  const draw = async (atMs: number) => {
    feed.push({ audio: "", frames: [{ ...frame, atMs }] });
    await vi.advanceTimersByTimeAsync(200);
  };
  await draw(100);
  await draw(300);
  await draw(500);
  const frames = [frame, { ...frame, atMs: 300 }, { ...frame, atMs: 500 }];
  expect(await feed.evidence(frames, 0, 400)).toEqual(frames.slice(0, 2));
  expect(await feed.evidence(frames, 400, 600)).toEqual([frame]);
  await draw(700);
  expect(await feed.evidence(frames, 600, 800)).toEqual([frame]);
  expect(drawImage).toHaveBeenCalledTimes(4);
  expect(ready).toHaveBeenCalledOnce();
  expect(sender.replaceTrack).toHaveBeenCalledOnce();
  feed.stop();
});

test("self-view shows the same frames as the outgoing track and clears on mute", async () => {
  const { feed, track, sender, drawImage, clearRect, ready } = camera();
  expect(ready).not.toHaveBeenCalled();
  feed.push({ audio: "", frames: [frame] });
  await vi.waitFor(() => expect(drawImage).toHaveBeenCalledOnce(), { timeout: 100 });
  expect(sender.replaceTrack).toHaveBeenCalledWith(track);
  expect(ready).toHaveBeenCalledOnce();
  feed.stop();
  expect(track.stop).toHaveBeenCalledOnce();
  expect(sender.replaceTrack).toHaveBeenLastCalledWith(null);
  expect(clearRect).toHaveBeenCalledWith(0, 0, 320, 240);
});

test("an in-flight image cannot block microphone audio or restore video after mute", async () => {
  let resolve!: () => void;
  const pending = new Promise<void>((done) => {
    resolve = done;
  });
  const { feed, sender, drawImage, ready, enqueue } = camera(() => pending);
  feed.push({ audio: "AAA=", frames: [frame] });
  feed.push({ audio: "AAA=", frames: [] });
  expect(enqueue).toHaveBeenCalledTimes(2);
  feed.stop();
  resolve();
  await pending;
  await Promise.resolve();
  expect(sender.replaceTrack).not.toHaveBeenCalled();
  expect(drawImage).not.toHaveBeenCalled();
  expect(ready).not.toHaveBeenCalled();
});

test("a missing camera feed reports an error instead of showing a blank self-view indefinitely", () => {
  vi.useFakeTimers();
  const { feed, ready } = camera();
  vi.advanceTimersByTime(3100);
  expect(() => feed.push({ audio: "", frames: [] })).toThrow(/Camera unavailable/);
  expect(ready).not.toHaveBeenCalled();
});
