import { cameraSupported } from "../platform";
import type { Frame } from "../practice/moments";

export type Preview = { canvas: HTMLCanvasElement; ready: () => void };

export function supportsVideo() {
  if (
    !cameraSupported ||
    !HTMLCanvasElement.prototype.captureStream ||
    !globalThis.RTCPeerConnection?.prototype.addTransceiver
  )
    return false;
  const codecs = globalThis.RTCRtpSender?.getCapabilities?.("video")?.codecs;
  return !codecs || codecs.some((codec) => codec.mimeType.toLowerCase() === "video/h264");
}

export function decode(frame: Frame) {
  const image = new Image();
  image.src = `data:image/jpeg;base64,${frame.jpeg}`;
  return image.decode().then(() => image);
}

export async function sentFrames(sender: RTCRtpSender) {
  if (typeof sender.getStats !== "function") return;
  const stats = await sender.getStats().catch(() => undefined);
  let count: number | undefined;
  stats?.forEach((entry) => {
    if (entry.type === "outbound-rtp" && typeof entry.framesEncoded === "number")
      count = (count ?? 0) + entry.framesEncoded;
  });
  return count;
}
