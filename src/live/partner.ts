import { errorCode } from "../i18n/errors";
import captureUrl from "./partner-capture.mjs?url&no-inline";
import type { LiveEvents } from "./session";

type AudioPart = { pcm: ArrayBuffer; atMs: number };
type AudioMessage = AudioPart | { done: true };
const unavailable = errorCode("output");

function audible(raw: Uint8Array) {
  const samples = new DataView(raw.buffer, raw.byteOffset, raw.length);
  let power = 0;
  let active = 0;
  for (let i = 0; i < raw.length; i += 2) {
    const sample = samples.getInt16(i, true);
    power += sample * sample;
    if (Math.abs(sample) >= 200) active++;
  }
  // A single click shouldn't create a missing-caption interval.
  const count = raw.length / 2;
  return active >= count / 16 && power >= count * 128 ** 2;
}

export class Partner {
  private context: AudioContext;
  private events: LiveEvents;
  private fail: (reason: string) => void;
  private player = new Audio();
  private tap?: AudioWorkletNode;
  private source?: MediaStreamAudioSourceNode;
  private origin?: number;
  private resumes: { atMs: number; offset: number }[] = [];
  private until = 0;
  private stopped = false;
  private endMs?: number;
  private flushed?: () => void;
  private speaking = false;
  private quiet = 0;

  constructor(context: AudioContext, events: LiveEvents, fail: (reason: string) => void) {
    this.context = context;
    this.events = events;
    this.fail = fail;
  }

  async prepare() {
    if (!this.context.audioWorklet || typeof AudioWorkletNode !== "function") return;
    try {
      await this.context.audioWorklet.addModule(captureUrl);
      if (this.stopped) return;
      const tap = new AudioWorkletNode(this.context, "lisani-partner", {
        channelCount: 1,
        channelCountMode: "explicit",
        outputChannelCount: [1],
      });
      this.tap = tap;
      tap.port.onmessage = ({ data }: MessageEvent<AudioMessage>) => {
        if ("done" in data) this.flushed?.();
        else this.archive(data);
      };
      // The tap's output is silent. The media element owns audible playback.
      tap.connect(this.context.destination);
    } catch {
      this.tap = undefined;
    }
  }

  attach(track: MediaStreamTrack) {
    if (this.stopped) return;
    const media = new MediaStream([track]);
    this.player.srcObject = media;
    void this.player.play().catch(() => {
      if (!this.stopped) this.fail(unavailable);
    });
    if (this.tap) {
      this.source?.disconnect();
      try {
        this.source = this.context.createMediaStreamSource(media);
        this.source.connect(this.tap);
      } catch {
        this.source = undefined;
      }
    }
  }

  start(elapsed: () => number) {
    const origin = this.context.currentTime * 1000;
    this.origin = origin;
    let paused: number | undefined;
    this.context.onstatechange = () => {
      // OS suspension freezes Web Audio while the conversation clock continues.
      const mediaMs = Math.round(this.context.currentTime * 1000 - origin);
      if (this.context.state !== "running") {
        paused ??= mediaMs;
        return;
      }
      if (paused === undefined) return;
      const offset = elapsed() - mediaMs;
      if (offset > (this.resumes.at(-1)?.offset ?? 0)) this.resumes.push({ atMs: paused, offset });
      paused = undefined;
    };
  }

  private archive({ pcm, atMs }: AudioPart) {
    if (this.origin === undefined) return;
    const start = Math.round(atMs - this.origin);
    let cursor = start;
    let offset = 0;
    for (const resume of this.resumes) {
      if (resume.atMs >= start + pcm.byteLength / 32) break;
      if (resume.atMs > cursor) {
        this.save(pcm.slice((cursor - start) * 32, (resume.atMs - start) * 32), cursor + offset);
        cursor = resume.atMs;
      }
      offset = resume.offset;
    }
    this.save(cursor === start ? pcm : pcm.slice((cursor - start) * 32), cursor + offset);
  }

  private save(pcm: ArrayBuffer, start: number) {
    const from = Math.max(0, this.until - start) * 32;
    if (pcm.byteLength <= from) return;
    const aligned = Math.max(start, this.until);
    const length = Math.min(pcm.byteLength - from, ((this.endMs ?? Infinity) - aligned) * 32);
    if (length <= 0) return;
    const raw = new Uint8Array(pcm, from, length);
    if (aligned > this.until + 100) this.gap(aligned);
    this.until = aligned + raw.length / 32;
    const active = audible(raw);
    if (active) {
      this.quiet = 0;
      this.events.partnerAudio?.(aligned, this.until);
    } else this.quiet += raw.length / 32;
    const speaking = active || (this.speaking && this.quiet < 180);
    if (speaking !== this.speaking) {
      this.speaking = speaking;
      this.events.speaking?.(speaking);
    }
    this.events.chunk({
      track: "partner",
      atMs: aligned,
      durationMs: raw.length / 32,
      data: btoa(String.fromCharCode(...raw)),
    });
  }

  private gap(endMs: number) {
    if (endMs > this.until)
      this.events.gap({ track: "partner", startMs: this.until, endMs, reason: "playback" });
  }

  async stop(endMs: number) {
    this.stopped = true;
    this.context.onstatechange = null;
    this.endMs = endMs;
    this.player.pause();
    this.player.srcObject = null;
    const tap = this.tap;
    if (tap) {
      if (this.source)
        await new Promise<void>((resolve) => {
          const timeout = setTimeout(resolve, 250);
          this.flushed = () => {
            clearTimeout(timeout);
            resolve();
          };
          tap.port.postMessage("flush");
        });
      this.source?.disconnect();
      tap.port.onmessage = null;
      tap.port.close();
      tap.disconnect();
    }
    if (!this.until || this.until + 100 < endMs) this.gap(endMs);
    if (this.speaking) this.events.speaking?.(false);
  }
}
