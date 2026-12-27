import { cameraSupported } from "../platform";

export type Frame = { atMs: number; jpeg: Uint8Array<ArrayBuffer> };
export const SHARED_FRAME_MS = 80;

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

export function unpack(packet: ArrayBuffer | number[]): Frame | undefined {
  // Tauri's postMessage fallback passes raw bytes as an array.
  const data = Array.isArray(packet) ? Uint8Array.from(packet).buffer : packet;
  if (data.byteLength === 0) return;
  if (data.byteLength <= 4) throw new Error("Missing preview image");
  return { atMs: new DataView(data).getUint32(0, true), jpeg: new Uint8Array(data, 4) };
}

export function encodeFrame(jpeg: Uint8Array): string {
  if ("toBase64" in jpeg && typeof jpeg.toBase64 === "function") return jpeg.toBase64();
  let bytes = "";
  for (let i = 0; i < jpeg.length; i += 16384)
    bytes += String.fromCharCode(...jpeg.subarray(i, i + 16384));
  return btoa(bytes);
}

export function previewSize(
  canvas: HTMLCanvasElement,
  { width, height }: Pick<ImageBitmap, "width" | "height">,
) {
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
