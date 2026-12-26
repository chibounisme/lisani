import { cameraSupported } from "../platform";

export type Frame = { atMs: number; jpeg: string };

export function videoCodecs() {
  if (
    !cameraSupported ||
    !HTMLCanvasElement.prototype.captureStream ||
    !globalThis.RTCPeerConnection?.prototype.addTransceiver
  )
    return [];
  try {
    return (
      globalThis.RTCRtpSender?.getCapabilities?.("video")?.codecs.filter(
        (codec) => codec.mimeType.toLowerCase() === "video/h264",
      ) ?? []
    );
  } catch {
    return [];
  }
}

export function decode(frame: Frame) {
  const image = new Image();
  image.src = `data:image/jpeg;base64,${frame.jpeg}`;
  return image.decode().then(() => image);
}

export async function videoProgress(sender: RTCRtpSender) {
  if (typeof sender.getStats !== "function") return;
  const stats = await sender.getStats().catch(() => undefined);
  let count: number | undefined;
  stats?.forEach((entry) => {
    const sent = entry.bytesSent ?? entry.framesEncoded;
    if (entry.type === "outbound-rtp" && typeof sent === "number") count = (count ?? 0) + sent;
  });
  return count;
}
