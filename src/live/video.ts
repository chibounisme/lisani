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

export function previewSize(canvas: HTMLCanvasElement, image: HTMLImageElement) {
  const { naturalWidth: width, naturalHeight: height } = image;
  if (!(width >= 16 && height >= 16)) return;
  const scale = Math.min(1, 640 / Math.max(width, height));
  canvas.width = Math.max(2, Math.round((width * scale) / 2) * 2);
  canvas.height = Math.max(2, Math.round((height * scale) / 2) * 2);
}

export async function videoProgress(sender: RTCRtpSender) {
  if (typeof sender.getStats !== "function") return;
  const stats = await sender.getStats().catch(() => undefined);
  let count: number | undefined;
  stats?.forEach((entry) => {
    if (entry.type !== "outbound-rtp" || entry.kind === "audio") return;
    const counters = [entry.bytesSent, entry.framesSent, entry.packetsSent].filter(Number.isFinite);
    if (!counters.length && Number.isFinite(entry.framesEncoded))
      counters.push(entry.framesEncoded);
    if (counters.length) count = (count ?? 0) + counters.reduce((a, b) => a + b, 0);
  });
  return count;
}
