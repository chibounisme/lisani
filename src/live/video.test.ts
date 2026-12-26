import { expect, test } from "vitest";
import { previewSize, videoProgress } from "./video";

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
    previewSize(canvas, { naturalWidth, naturalHeight } as HTMLImageElement);
    expect([canvas.width, canvas.height]).toEqual([width, height]);
  },
);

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
