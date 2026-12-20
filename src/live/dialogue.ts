import { invoke } from "@tauri-apps/api/core";
import type { Progress } from "../conversation/api";
import type { Frame } from "../practice/moments";
import type { Chunk, Feed } from "./feed";
import { drainSpeech } from "./playback";
import { type EventData, Timeline } from "./timeline";

// The model speaks first when it hears a complete thought. Keep the incoming
// events while the native side seals the local recording for review.
export class Dialogue {
  private timeline = new Timeline();
  private started?: number;
  private answered = false;
  private receive?: (event: Progress) => void;

  private feed: Feed;
  private clock: () => number;
  private partner: () => void;
  constructor(feed: Feed, clock: () => number, partner: () => void) {
    this.feed = feed;
    this.clock = clock;
    this.partner = partner;
  }

  get duration() {
    return Math.round(this.feed.duration);
  }
  get videoMs() {
    return this.feed.videoMs;
  }

  async push(chunk: Chunk) {
    if (this.answered) return;
    if (chunk.audio && this.started === undefined) {
      this.started = this.clock();
      this.timeline.startClip(this.started, 120000);
      this.timeline.waitForReply(this.started);
    }
    await this.feed.push(chunk);
  }

  event(data: EventData) {
    if (this.started === undefined) return;
    this.timeline.receive(data, this.clock(), false, true, (event) => {
      if (event.kind === "audio" && !this.answered) {
        this.answered = true;
        this.feed.stop();
        this.partner();
      }
      this.receive?.(event);
    });
  }

  stop() {
    this.feed.stop();
    this.timeline.stop();
  }

  async result(
    id: number,
    rtc: RTCPeerConnection,
    signal: AbortSignal,
    receive?: (event: Progress) => void,
  ) {
    if (!this.answered || this.started === undefined) throw new Error("Missing live reply");
    this.receive = receive;
    receive?.({ kind: "audio" });
    receive?.({ kind: "caption", text: this.timeline.output });
    // Consume the verified take once for review. Its PCM has already been sent.
    const media = await invoke<{ frames: Frame[] }>("live_media", { id });
    signal.throwIfAborted();
    const duration = this.duration;
    this.timeline.startClip(this.started, duration);
    const frames = await this.feed.evidence(media.frames);
    await this.timeline.done;
    await drainSpeech(rtc, signal);
    return {
      text: this.timeline.output.trim(),
      segments: this.timeline.segments(),
      frames,
    };
  }
}

export function acknowledge(
  eventId: string,
  signal: AbortSignal,
  install: (callback: (event: EventData) => void) => void,
  send: () => void,
  timeout: () => void,
) {
  return new Promise<number>((resolve, reject) => {
    const timer = setTimeout(timeout, 8000);
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    signal.addEventListener("abort", abort, { once: true });
    install((event) => {
      if (
        event.type !== "session.instructions.appended" ||
        event.client_event_id !== eventId ||
        typeof event.end_ms !== "number" ||
        !Number.isFinite(event.end_ms) ||
        event.end_ms < 0
      )
        return;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      resolve(performance.now() - event.end_ms);
    });
    send();
  });
}
