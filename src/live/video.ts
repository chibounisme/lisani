import { cameraSupported } from "../platform";
import type { Frame } from "../practice/moments";

// Reserve a sender without a track. Only a submitted recording can attach video.
export function reserveVideo(rtc: RTCPeerConnection) {
  if (!cameraSupported || !HTMLCanvasElement.prototype.captureStream || !rtc.addTransceiver) return;
  const codecs = globalThis.RTCRtpSender?.getCapabilities?.("video")?.codecs;
  if (codecs && !codecs.some((codec) => codec.mimeType.toLowerCase() === "video/h264")) return;
  return rtc.addTransceiver("video", { direction: "sendonly" }).sender;
}

function decode(frame: Frame) {
  const image = new Image();
  image.src = `data:image/jpeg;base64,${frame.jpeg}`;
  return image.decode().then(() => image);
}

async function sentFrames(sender: RTCRtpSender) {
  if (typeof sender.getStats !== "function") return;
  const stats = await sender.getStats().catch(() => undefined);
  let count: number | undefined;
  stats?.forEach((entry) => {
    if (entry.type === "outbound-rtp" && typeof entry.framesEncoded === "number")
      count = (count ?? 0) + entry.framesEncoded;
  });
  return count;
}

// Playback and evidence share a clock. A stalled webview must not supply visual checkpoints
// for frames it failed to draw. Decode one frame ahead and drop stale images.
export async function videoTrack(sender: RTCRtpSender, frames: Frame[], signal: AbortSignal) {
  const canvas = document.createElement("canvas");
  const brush = canvas.getContext("2d");
  const first = frames[0];
  if (!first || !brush || !canvas.captureStream) throw "Camera unavailable.";
  const image = await decode(first).catch(() => undefined);
  if (!image) throw "Camera unavailable.";
  signal.throwIfAborted();
  canvas.width = 320;
  canvas.height = 240;
  const track = canvas.captureStream(5).getVideoTracks()[0];
  if (!track) throw "Camera unavailable.";
  const drawn: Frame[] = [];
  let animation = 0;
  let active = true;
  let next: HTMLImageElement | undefined = image;
  let index = 0;
  function release() {
    active = false;
    cancelAnimationFrame(animation);
    track?.stop();
    signal.removeEventListener("abort", release);
  }
  signal.addEventListener("abort", release, { once: true });
  try {
    await sender.replaceTrack(track);
    const baseline = await sentFrames(sender);
    signal.throwIfAborted();
    return {
      start(elapsed: () => number) {
        const draw = () => {
          if (!active) return;
          const time = elapsed();
          const frame = frames[index];
          if (!frame) return;
          if (frame.atMs <= time) {
            if (next && time - frame.atMs < 200) {
              const scale = Math.min(320 / next.width, 240 / next.height);
              const w = next.width * scale,
                h = next.height * scale;
              brush.clearRect(0, 0, 320, 240);
              brush.drawImage(next, (320 - w) / 2, (240 - h) / 2, w, h);
              drawn.push(frame);
            }
            next = undefined;
            while (frames[index] && (frames[index]?.atMs ?? Infinity) <= time) index++;
            const ahead = frames[index];
            if (ahead)
              void decode(ahead).then(
                (img) => {
                  if (active && frames[index] === ahead) next = img;
                },
                () => {
                  /* The skipped frame supplies no evidence. */
                },
              );
          }
          animation = requestAnimationFrame(draw);
        };
        draw();
      },
      async finish() {
        release();
        if (signal.aborted) return [];
        const sent = await sentFrames(sender);
        await sender.replaceTrack(null);
        if (sent !== undefined && sent - (baseline ?? 0) < Math.min(3, drawn.length)) return [];
        return drawn;
      },
    };
  } catch (error) {
    release();
    throw error;
  }
}
