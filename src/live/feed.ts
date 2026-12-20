import type { Frame } from "../practice/moments";
import { decode, sentFrames } from "./video";

export type Chunk = { audio: string; frames: Frame[] };

export function decodeAudio(context: AudioContext, audio: string) {
  const pcm = atob(audio);
  if (!pcm.length || pcm.length % 2) throw new Error("Invalid audio");
  const buffer = context.createBuffer(1, pcm.length / 2, 16000);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    const raw = pcm.charCodeAt(i * 2) | (pcm.charCodeAt(i * 2 + 1) << 8);
    samples[i] = ((raw << 16) >> 16) / 32768;
  }
  return buffer;
}

// Polling can deliver several 20 ms native blocks at once. Queue them on the
// audio clock, with one block of headroom, and drop the entire queue on mute.
export class Feed {
  private sources = new Set<AudioBufferSourceNode>();
  private until = 0;
  private closed = false;
  private canvas?: HTMLCanvasElement;
  private track?: MediaStreamTrack;
  private baseline?: number;
  private drawn: number[] = [];
  duration = 0;
  get videoMs() {
    return this.drawn.length ? Math.round(this.duration) : 0;
  }

  private context: AudioContext;
  private destination: MediaStreamAudioDestinationNode;
  private sender?: RTCRtpSender;
  constructor(
    context: AudioContext,
    destination: MediaStreamAudioDestinationNode,
    sender?: RTCRtpSender,
  ) {
    this.context = context;
    this.destination = destination;
    this.sender = sender;
  }

  async push(chunk: Chunk) {
    if (this.closed) return;
    if (chunk.audio) {
      const context = this.context;
      if (context.state !== "running" || this.until > context.currentTime + 0.5)
        throw new Error("Microphone stream stalled");
      const source = context.createBufferSource();
      source.buffer = decodeAudio(context, chunk.audio);
      source.connect(this.destination);
      source.onended = () => {
        this.sources.delete(source);
        source.disconnect();
      };
      this.sources.add(source);
      const start = this.until > context.currentTime ? this.until : context.currentTime + 0.02;
      source.start(start);
      this.until = start + source.buffer.duration;
      this.duration += source.buffer.duration * 1000;
    }
    const frame = chunk.frames.at(-1);
    if (!frame) return;
    if (!this.sender) throw new Error("Unexpected camera frame");
    const image = await decode(frame);
    if (this.closed) return;
    if (!this.canvas) {
      this.canvas = document.createElement("canvas");
      this.canvas.width = 320;
      this.canvas.height = 240;
      this.baseline = await sentFrames(this.sender);
      if (this.closed) return;
      this.track = this.canvas.captureStream(5).getVideoTracks()[0];
      if (!this.track) throw "Camera unavailable.";
      await this.sender.replaceTrack(this.track);
      if (this.closed) return;
    }
    const brush = this.canvas.getContext("2d");
    if (!brush) throw "Camera unavailable.";
    brush.drawImage(image, 0, 0, 320, 240);
    this.drawn.push(frame.atMs);
  }

  stop() {
    if (this.closed) return;
    this.closed = true;
    for (const source of this.sources) source.disconnect();
    this.sources.clear();
    this.track?.stop();
    if (this.track && this.sender)
      void this.sender.replaceTrack(null).catch(() => (this.drawn = []));
  }

  async evidence(frames: Frame[]) {
    if (!this.sender || !this.drawn.length) return [];
    const sent = await sentFrames(this.sender);
    if (
      sent === undefined ||
      this.baseline === undefined ||
      sent - this.baseline < this.drawn.length
    )
      return [];
    const drawn = new Set(this.drawn);
    return frames.filter((frame) => drawn.has(frame.atMs));
  }
}
