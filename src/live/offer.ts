import { invoke } from "@tauri-apps/api/core";
import { errorCode } from "../i18n/errors";

export function createConnection() {
  // Fail before allocating a peer or sending an offer on webviews without live audio.
  if (
    typeof RTCPeerConnection !== "function" ||
    typeof MediaStream !== "function" ||
    typeof Audio !== "function" ||
    typeof AudioContext !== "function" ||
    typeof AudioContext.prototype.createConstantSource !== "function" ||
    typeof AudioContext.prototype.createMediaStreamDestination !== "function"
  )
    throw errorCode("liveAudio");
  return new RTCPeerConnection();
}

type NativeOffer = { sdp: string; video: boolean; usageId?: number };

// Some WebKit versions gather candidates without ever signalling completion.
// Send the best available local description once, as Live doesn't use trickle ICE.
export async function offer(
  rtc: RTCPeerConnection,
  id: number,
  camera: boolean,
  signal: AbortSignal,
) {
  await rtc.setLocalDescription(await rtc.createOffer());
  signal.throwIfAborted();
  if (rtc.iceGatheringState !== "complete") {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(done, 2000);
      function done() {
        clearTimeout(timer);
        signal.removeEventListener("abort", done);
        rtc.onicegatheringstatechange = null;
        resolve();
      }
      signal.addEventListener("abort", done, { once: true });
      rtc.onicegatheringstatechange = () => {
        if (rtc.iceGatheringState === "complete") done();
      };
    });
  }
  signal.throwIfAborted();
  const result = await invoke<NativeOffer | string>("live_offer", {
    id,
    sdp: rtc.localDescription?.sdp,
    camera,
  });
  signal.throwIfAborted();
  return typeof result === "string" ? { sdp: result, video: camera } : result;
}
