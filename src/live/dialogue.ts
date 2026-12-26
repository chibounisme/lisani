import { invoke } from "@tauri-apps/api/core";
import type { Progress } from "../conversation/api";
import type { Frame } from "../practice/moments";
import { turnLimit } from "../ui/turn";
import type { Chunk, Feed } from "./feed";
import { type EventData, Timeline } from "./timeline";

// A reply can start while the caller is still speaking. This window only groups
// the local recording for review. It never gates audio going to or from Live.
const overlapMs = 400;

export class LiveAnswer {
  readonly timeline: Timeline;
  readonly throughMs: number;
  readonly duration: number;
  private feed: Feed;
  private receive?: (event: Progress) => void;

  constructor(feed: Feed, timeline: Timeline, offset: number, throughMs: number) {
    this.feed = feed;
    this.timeline = timeline;
    this.throughMs = throughMs;
    this.duration = throughMs - offset;
  }

  event(data: EventData, now: number) {
    this.timeline.receive(data, now, false, true, this.receive);
  }

  async result(id: number, signal: AbortSignal, receive?: (event: Progress) => void) {
    this.receive = receive;
    receive?.({ kind: "audio" });
    receive?.({ kind: "caption", text: this.timeline.output });
    const media = await invoke<{ frames: Frame[] }>("live_media", { id });
    signal.throwIfAborted();
    await this.timeline.done;
    signal.throwIfAborted();
    const frames = await this.feed.evidence(
      media.frames,
      this.throughMs - this.duration,
      this.throughMs,
    );
    return {
      text: this.timeline.output.trim(),
      segments: this.timeline.segments(),
      frames,
    };
  }
}

export class Dialogue {
  private timeline = new Timeline();
  private started?: number;
  private offset = 0;
  private heard = false;
  private previous?: LiveAnswer;
  private pending?: ReturnType<typeof setTimeout>;
  private stopped = false;
  private feed: Feed;
  private clock: () => number;
  private partner: (answer: LiveAnswer) => Promise<void>;

  constructor(
    feed: Feed,
    clock: () => number,
    partner: (answer: LiveAnswer) => Promise<void>,
    previous?: LiveAnswer,
  ) {
    this.feed = feed;
    this.clock = clock;
    this.partner = partner;
    if (previous) this.follow(previous);
  }

  private follow(answer: LiveAnswer) {
    this.previous = answer;
    void answer.timeline.done.then(() => {
      if (this.previous === answer) this.previous = undefined;
    });
  }

  get videoMs() {
    return this.feed.videoMs;
  }

  push(chunk: Chunk, speech = false) {
    if (this.stopped) return;
    if (chunk.audio && this.started === undefined) {
      this.started = this.clock();
      this.timeline.startClip(this.started, turnLimit);
      this.timeline.waitForReply(this.started);
    }
    this.heard ||= speech;
    this.feed.push(chunk);
  }

  event(data: EventData) {
    if (this.started === undefined || this.stopped) return;
    const now = this.clock();
    const timeline = this.timeline;
    const previous = this.previous;
    if (previous) {
      const lateInput =
        data.type === "session.input_transcript.delta" &&
        typeof data.end_ms === "number" &&
        data.end_ms <= this.started + this.offset;
      const trailingOutput =
        data.type === "session.output_transcript.delta" &&
        (timeline.inputEnd === undefined ||
          (typeof data.end_ms === "number" && data.end_ms <= timeline.inputEnd));
      if (lateInput || trailingOutput) {
        previous.event(data, now);
        return;
      }
    }
    const fragment = timeline.receive(data, now, false, true);
    if (fragment === "input") this.heard = true;
    if (fragment && timeline.overlapping) {
      clearTimeout(this.pending);
      this.pending = undefined;
      timeline.resetReply();
      return fragment;
    }
    if (fragment !== "output" || this.pending !== undefined) return fragment;
    const throughMs = Math.round(this.feed.duration);
    this.pending = setTimeout(() => {
      this.pending = undefined;
      if (this.stopped || this.started === undefined || !this.heard || throughMs <= this.offset) {
        timeline.resetReply();
        return;
      }
      const answer = new LiveAnswer(this.feed, timeline, this.offset, throughMs);
      timeline.startClip(this.started + this.offset, answer.duration);
      this.follow(answer);
      this.offset = throughMs;
      this.heard = false;
      this.timeline = new Timeline();
      this.timeline.startClip(this.started + this.offset, turnLimit);
      this.timeline.waitForReply(this.started + this.offset);
      void this.partner(answer);
    }, overlapMs);
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.pending);
    this.feed.stop();
    this.timeline.stop();
  }
}
