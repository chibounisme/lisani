import { expect, test } from "vitest";
import { encodeFrame, previewSize, unpack, videoProgress } from "./video";

test.each([
  [1280, 720, 640, 360],
  [1080, 1920, 360, 640],
  [640, 480, 640, 480],
  [481, 361, 482, 362],
  [1, 1, 640, 480],
])(
  "the preview keeps %ix%i frames proportional and uses even H.264 dimensions",
  (naturalWidth, naturalHeight, width, height) => {
    const canvas = { width: 640, height: 480 } as HTMLCanvasElement;
    previewSize(canvas, { width: naturalWidth, height: naturalHeight });
    expect([canvas.width, canvas.height]).toEqual([width, height]);
  },
);

test("a binary preview frame retains its microphone time through both IPC transports", () => {
  const data = [0x12, 0x34, 0x56, 0x78, 255, 216, 10, 255, 217];
  for (const packet of [data, Uint8Array.from(data).buffer]) {
    const frame = unpack(packet);
    expect(frame?.atMs).toBe(0x78563412);
    expect(frame?.jpeg).toEqual(Uint8Array.from(data.slice(4)));
  }
  expect(unpack([])).toBeUndefined();
  expect(unpack(new ArrayBuffer(0))).toBeUndefined();
  expect(() => unpack([1, 2, 3, 4])).toThrow();
});

test("the largest live image survives archive conversion on older WebKit too", () => {
  const jpeg = Uint8Array.from({ length: 128 * 1024 }, (_, i) => i % 256);
  const encoded = Buffer.from(jpeg).toString("base64");
  expect(encodeFrame(jpeg)).toBe(encoded);
  Object.defineProperty(jpeg, "toBase64", { value: undefined });
  expect(encodeFrame(jpeg)).toBe(encoded);
});

test("sender progress uses packets and frames when byte counts are unavailable", async () => {
  const sender = {
    getStats: async () => [
      { type: "outbound-rtp", kind: "audio", bytesSent: 212 },
      { type: "inbound-rtp", kind: "video", framesSent: 240 },
      { type: "outbound-rtp", bytesSent: 0, framesSent: 6, packetsSent: 8, framesEncoded: 20 },
      { type: "outbound-rtp", framesEncoded: 7 },
    ],
  } as unknown as RTCRtpSender;
  expect(await videoProgress(sender)).toBe(21);
});

test("missing sender stats do not signal a frozen camera", async () => {
  expect(await videoProgress({} as RTCRtpSender)).toBeUndefined();
  expect(
    await videoProgress({ getStats: async () => new Map() } as unknown as RTCRtpSender),
  ).toBeUndefined();
});
