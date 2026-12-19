import { invoke } from "@tauri-apps/api/core";
import type { Frame } from "../practice/moments";
import { videoTrack } from "./video";

type Media = { audio: string; frames: Frame[] };

// This stream has no microphone input. Only the approved clip enters the peer.
export class ClipStream {
  private context = new AudioContext();
  readonly destination = this.context.createMediaStreamDestination();

  async resume() {
    if (this.context.state !== "running") await this.context.resume();
    if (this.context.state !== "running") throw "Can’t play audio. Check your output device.";
  }

  close() {
    for (const track of this.destination.stream.getTracks()) track.stop();
    void this.context.close();
  }

  async send(
    id: number,
    sender: RTCRtpSender | undefined,
    begin: (durationMs: number) => void,
    signal: AbortSignal,
  ) {
    const { audio, frames } = await invoke<Media>("live_media", { id });
    signal.throwIfAborted();
    if (frames.length && !sender) throw new Error("Unexpected camera frames");
    await this.resume();
    const pcm = atob(audio);
    const buffer = this.context.createBuffer(1, pcm.length / 2, 16000);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      const raw = pcm.charCodeAt(i * 2) | (pcm.charCodeAt(i * 2 + 1) << 8);
      samples[i] = ((raw << 16) >> 16) / 32768;
    }
    signal.throwIfAborted();
    const video = sender ? await videoTrack(sender, frames, signal) : undefined;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.destination);
    try {
      signal.throwIfAborted();
      const start = this.context.currentTime;
      begin(Math.round(buffer.duration * 1000));
      video?.start(() => (this.context.currentTime - start) * 1000);
      await new Promise<void>((resolve, reject) => {
        const stop = () => reject(signal.reason);
        signal.addEventListener("abort", stop, { once: true });
        source.onended = () => {
          signal.removeEventListener("abort", stop);
          resolve();
        };
        source.start();
      });
    } finally {
      source.disconnect();
    }
    return (await video?.finish()) ?? [];
  }
}
