import type { Frame } from "../practice/moments";
import { decode, type Preview, sentFrames } from "./video";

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
  private track?: MediaStreamTrack;
  private drawing = false;
  private failed = false;
  private latest?: Frame;
  private lastImage = performance.now();
  private baseline?: number;
  private drawn: number[] = [];
  private frameCount = 0;
  duration = 0;
  get videoMs() {
    return this.frameCount ? Math.round(this.duration) : 0;
  }

  private context: AudioContext;
  private destination: MediaStreamAudioDestinationNode;
  private camera?: Preview & { sender: RTCRtpSender };
  constructor(
    context: AudioContext,
    destination: MediaStreamAudioDestinationNode,
    camera?: Preview & { sender: RTCRtpSender },
  ) {
    this.context = context;
    this.destination = destination;
    this.camera = camera;
  }

  push(chunk: Chunk) {
    if (this.closed) return;
    if (this.camera && (this.failed || performance.now() - this.lastImage > 3000))
      throw "Camera unavailable. Check access or turn the camera off and try again.";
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
    if (!this.camera) throw new Error("Unexpected camera frame");
    // Never hold up the next microphone poll while a frame decodes or the track attaches.
    this.latest = frame;
    if (!this.drawing) void this.draw(this.camera);
  }

  private async draw({ canvas, sender, ready }: Preview & { sender: RTCRtpSender }) {
    this.drawing = true;
    try {
      while (this.latest && !this.closed) {
        const frame = this.latest;
        this.latest = undefined;
        const image = await decode(frame);
        if (this.closed) return;
        if (!this.track) {
          this.baseline = await sentFrames(sender);
          if (this.closed) return;
          this.track = canvas.captureStream(5).getVideoTracks()[0];
          if (!this.track) throw new Error("Missing video track");
          await sender.replaceTrack(this.track);
          if (this.closed) return;
        }
        const brush = canvas.getContext("2d");
        if (!brush) throw new Error("Missing camera preview");
        brush.drawImage(image, 0, 0, canvas.width, canvas.height);
        this.lastImage = performance.now();
        this.drawn.push(frame.atMs);
        if (++this.frameCount === 1) ready();
      }
    } catch {
      this.failed = true;
    } finally {
      this.drawing = false;
    }
  }

  stop() {
    if (this.closed) return;
    this.closed = true;
    for (const source of this.sources) source.disconnect();
    this.sources.clear();
    this.latest = undefined;
    if (this.camera && this.track) {
      const { canvas, sender } = this.camera;
      this.track.stop();
      void sender.replaceTrack(null).catch(() => (this.drawn = []));
      canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  async evidence(frames: Frame[], offset: number, through: number) {
    if (!this.camera || !this.drawn.length) return [];
    const next = this.drawn.findIndex((ms) => ms >= through);
    const eligible = this.drawn.splice(0, next < 0 ? this.drawn.length : next);
    const count = this.frameCount - this.drawn.length;
    const sent = await sentFrames(this.camera.sender);
    if (sent === undefined || this.baseline === undefined || sent - this.baseline < count)
      return [];
    const drawn = new Set(eligible);
    return frames.filter((frame) => drawn.has(frame.atMs + offset));
  }
}
