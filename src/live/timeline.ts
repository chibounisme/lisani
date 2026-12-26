import type { Progress } from "../conversation/api";
import type { Segment } from "../desktop";
import { phrases } from "./checkpoints";

export type EventData = {
  type: string;
  delta?: unknown;
  start_ms?: unknown;
  end_ms?: unknown;
  session?: { model?: string };
};

export class Timeline {
  private parts: Segment[] = [];
  private origin = 0;
  private duration = 0;
  private after?: number;
  private firstOutput?: { startMs: number; endMs: number };
  private timer?: ReturnType<typeof setTimeout>;
  private resolve?: () => void;
  readonly done = new Promise<void>((resolve) => {
    this.resolve = resolve;
  });
  output = "";

  get inputEnd() {
    return this.parts.at(-1)?.endMs;
  }

  get overlapping() {
    const word = this.parts.at(-1);
    const reply = this.firstOutput;
    return word && reply && (word.startMs >= reply.startMs || word.endMs > reply.endMs);
  }

  resetReply() {
    this.stop();
    this.firstOutput = undefined;
    this.output = "";
  }

  startClip(origin: number, duration: number) {
    this.origin = origin;
    this.duration = duration;
  }

  waitForReply(start: number) {
    this.after = start;
  }

  segments() {
    return phrases(this.parts, this.origin, this.duration);
  }

  receive(
    event: EventData,
    now: number,
    review: boolean,
    audio: boolean,
    notify?: (event: Progress) => void,
  ) {
    const { delta, start_ms: startMs, end_ms: endMs } = event;
    if (
      typeof delta !== "string" ||
      !delta ||
      typeof startMs !== "number" ||
      typeof endMs !== "number" ||
      !Number.isFinite(startMs) ||
      !Number.isFinite(endMs) ||
      endMs <= startMs ||
      startMs < 0
    )
      return;
    if (
      event.type === "session.input_transcript.delta" &&
      this.duration &&
      endMs > this.origin &&
      startMs < this.origin + this.duration + 400
    ) {
      this.parts.push({ text: delta, startMs, endMs });
      if (!this.output) notify?.({ kind: "input", text: this.parts.map((s) => s.text).join("") });
      return "input";
    }
    if (
      this.after === undefined ||
      event.type !== "session.output_transcript.delta" ||
      endMs <= this.after
    )
      return;
    if (!review && !this.output && audio) notify?.({ kind: "audio" });
    this.firstOutput ??= { startMs, endMs };
    this.output += delta;
    if (!review) notify?.({ kind: "caption", text: this.output });
    // WebRTC has no response-done event. Allow time for final input fragments and trailing speech.
    this.stop();
    const wait = review
      ? /end review[.!\s]*$/i.test(this.output)
        ? 0
        : 4500
      : Math.max(1200, endMs - now + 400);
    this.timer = setTimeout(() => this.resolve?.(), wait);
    return "output";
  }

  stop() {
    clearTimeout(this.timer);
  }

  finish() {
    this.stop();
    this.resolve?.();
  }
}
