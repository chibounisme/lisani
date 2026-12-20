import { invoke } from "@tauri-apps/api/core";
import type { EventData } from "./timeline";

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
    throw "Live audio is unavailable. Check for system updates.";
  return new RTCPeerConnection();
}

// Some WebKit versions gather candidates without ever signalling completion.
// Send the best available local description once, as Live doesn't use trickle ICE.
async function offer(rtc: RTCPeerConnection, id: number, camera: boolean, signal: AbortSignal) {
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
  const sdp = await invoke<string>("live_offer", { id, sdp: rtc.localDescription?.sdp, camera });
  signal.throwIfAborted();
  return sdp;
}

export async function connect(
  rtc: RTCPeerConnection,
  id: number,
  camera: boolean,
  signal: AbortSignal,
  install: (callback: (event: EventData) => void) => void,
) {
  const sdp = await offer(rtc, id, camera, signal);
  const ready = new Promise<number>((resolve, reject) => {
    install((event) => {
      if (event.type !== "session.started") return;
      if (
        event.session?.model &&
        !/^gpt-live-1\.2(?:-\d{4}-\d{2}-\d{2})?$/.test(event.session.model)
      ) {
        reject("OpenAI could not reply.");
        return;
      }
      resolve(performance.now());
    });
  });
  const [start] = await Promise.all([ready, rtc.setRemoteDescription({ type: "answer", sdp })]);
  return start;
}
