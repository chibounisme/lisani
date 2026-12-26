import { expect, test, vi } from "vitest";
import { decodeAudio, Feed } from "./feed";

function audio() {
  const enqueue = vi.fn();
  const detach = vi.fn();
  const context = {
    state: "running",
    currentTime: 1,
    createBuffer: (_: number, length: number, rate: number) => {
      const channel = new Float32Array(length);
      return { getChannelData: () => channel, duration: length / rate };
    },
    createBufferSource: () => ({ start: enqueue, connect: vi.fn(), disconnect: detach }),
  } as unknown as AudioContext;
  return {
    context,
    enqueue,
    detach,
    feed: new Feed(context, {} as MediaStreamAudioDestinationNode),
  };
}

test("signed little endian mono samples round trip at 16 kHz", () => {
  const { context } = audio();
  const pcm = btoa(String.fromCharCode(0, 128, 0, 0, 0, 64, 255, 127));
  const buffer = decodeAudio(context, pcm);
  expect(buffer.duration).toBe(4 / 16000);
  expect([...buffer.getChannelData(0)]).toEqual([-1, 0, 0.5, 32767 / 32768]);
  expect(() => decodeAudio(context, "AA==")).toThrow();
});

test("scheduled blocks use a common audio clock and mute drops pending playback immediately", () => {
  const { feed, enqueue, detach } = audio();
  const chunk = { audio: btoa("a".repeat(32 * 20)) };
  feed.push(chunk);
  feed.push(chunk);
  expect(enqueue.mock.calls).toEqual([[1.02], [1.04]]);
  feed.stop();
  feed.push(chunk);
  expect(enqueue).toHaveBeenCalledTimes(2);
  expect(detach).toHaveBeenCalledTimes(2);
});

test("a stalled sender does not accumulate a queue", () => {
  const { feed } = audio();
  const chunk = { audio: btoa("a".repeat(32 * 500)) };
  feed.push(chunk);
  expect(() => feed.push(chunk)).toThrow("stalled");
  feed.stop();
});
