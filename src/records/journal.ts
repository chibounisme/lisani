import type { Meter } from "../desktop";
import { LivePace } from "../insights/speech/faster";
import type { Caption, LiveChunk, LiveGap } from "../live/session";
import { alignTurns } from "./alignment";
import { append, persist } from "./archive";
import { blankCall, type Call, type Launch, type Measurement } from "./call";
import { addRange } from "./intervals";
import { Transcript } from "./transcript";

function batch(chunks: LiveChunk[], remaining: number) {
  const group = [];
  let encoded = 0;
  for (const chunk of chunks) {
    encoded += chunk.data.length;
    if (group.length >= remaining || group.length >= 192 || encoded > 8_000_000) break;
    group.push(chunk);
  }
  return group;
}

export class Journal {
  private call: Call;
  private transcript = new Transcript();
  private pace = new LivePace();
  private buffer: LiveChunk[] = [];
  private lastMeasurement?: Measurement;
  private at = 0;
  private latest = 0;
  private pending?: Promise<void>;
  private failure = false;
  private dirty = false;
  private sealed = false;
  private videoReview = false;
  private timer?: ReturnType<typeof setTimeout>;
  private problem: () => void;
  private silentAt?: number;

  constructor(launch: Launch, problem: () => void) {
    this.call = blankCall(launch);
    this.problem = problem;
  }
  get id() {
    return this.call.id;
  }
  get hasContent() {
    return this.call.turns.length > 0 || !!this.call.durationMs;
  }
  quiet(from: number, through: number) {
    if (this.sealed || this.silentAt !== undefined || this.lastMeasurement?.kind !== "speech")
      return;
    const endMs = this.lastMeasurement.endMs;
    const startMs = endMs - (through - from);
    if (startMs < this.lastMeasurement.startMs || startMs >= endMs) return;
    this.call.measures.push({ kind: "quiet", startMs, endMs });
    this.schedule();
  }
  create() {
    return persist(this.snapshot(), true);
  }
  authorizeVideo(enabled: boolean) {
    if (this.sealed) return;
    this.videoReview = enabled;
    if (this.call.video && this.call.reviewVideo !== enabled) {
      this.call.reviewVideo = enabled;
      this.schedule();
    }
  }
  setUsage(id?: number) {
    if (this.sealed) return;
    this.call.usageId = id;
  }
  private snapshot() {
    const copy = structuredClone(this.call);
    // A crash during mute must leave the same audio mask as a finished call.
    if (this.silentAt !== undefined && this.silentAt < copy.durationMs)
      copy.measures.push({ kind: "mute", startMs: this.silentAt, endMs: copy.durationMs });
    return copy;
  }
  private schedule() {
    if (this.sealed || this.failure || !this.hasContent) return;
    this.dirty = true;
    if (this.timer || this.pending) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.flush();
    }, 500);
  }

  private flush() {
    if (this.pending) return this.pending;
    this.dirty = false;
    const copy = this.snapshot();
    let remaining = this.buffer.length;
    this.pending = (async () => {
      while (remaining > 0) {
        const group = batch(this.buffer, remaining);
        if (!group.length) throw new Error("Invalid media");
        await append(this.id, group);
        this.buffer.splice(0, group.length);
        remaining -= group.length;
      }
      await persist(copy);
    })()
      .catch(() => {
        this.failure = true;
        this.problem();
      })
      .finally(() => {
        this.pending = undefined;
        if (this.dirty || this.buffer.length) this.schedule();
      });
    return this.pending;
  }
  caption(value: Caption, receivedAtMs?: number) {
    if (this.sealed || !this.transcript.add(value)) return;
    this.pace.received(value, receivedAtMs);
    this.call.turns = this.transcript.turns();
    this.call.durationMs = Math.max(this.call.durationMs, value.endMs);
    this.schedule();
    return this.call.turns;
  }
  quicker(atMs: number) {
    return !this.sealed && this.silentAt === undefined && this.pace.quicker(this.call, atMs);
  }
  chunk(chunk: LiveChunk) {
    if (this.sealed) return;
    const { atMs, durationMs, track } = chunk;
    this.buffer.push(chunk);
    const end = atMs + Math.max(durationMs, 1);
    // Audio coverage must match the archive byte ranges, including one-millisecond holes.
    addRange(this.call.ranges[track], atMs, end, track === "camera" ? 300 : 0);
    if (track === "camera") {
      this.call.video = true;
      this.call.reviewVideo = this.videoReview;
    }
    if (track === "you") {
      this.at = Math.max(this.at, atMs);
      this.latest = end;
    }
    this.call.durationMs = Math.max(this.call.durationMs, end);
    this.schedule();
  }
  gap(gap: LiveGap) {
    if (this.sealed || gap.endMs <= gap.startMs) return;
    this.call.gaps.push(gap);
    this.call.durationMs = Math.max(this.call.durationMs, gap.endMs);
    if (gap.track === "you") this.lastMeasurement = undefined;
    this.schedule();
  }
  partnerAudio(startMs: number, endMs: number) {
    if (this.sealed) return;
    this.call.partnerSpeech ??= [];
    addRange(this.call.partnerSpeech, startMs, endMs, 0);
    this.schedule();
  }
  level(meter: Meter) {
    if (this.sealed || this.silentAt !== undefined) return;
    const end = this.latest;
    const start = Math.max(this.at, end - 100);
    if (end <= start) return;
    this.at = end;
    if (meter.interrupted || meter.analyzedMs === null || !Number.isFinite(meter.analyzedMs)) {
      this.lastMeasurement = undefined;
      return;
    }
    if (meter.speech) this.call.speechMs += end - start;
    const kind = meter.clipping ? "clipping" : meter.speech ? "speech" : null;
    if (!kind) {
      this.lastMeasurement = undefined;
      return;
    }
    if (this.lastMeasurement?.kind === kind && start === this.lastMeasurement.endMs) {
      this.lastMeasurement.endMs = end;
    } else {
      this.lastMeasurement = { kind, startMs: start, endMs: end };
      this.call.measures.push(this.lastMeasurement);
    }
  }
  mute(paused: boolean, atMs: number) {
    if (this.sealed) return;
    this.lastMeasurement = undefined;
    if (paused) {
      this.silentAt ??= atMs;
      this.schedule();
      return;
    }
    if (this.silentAt !== undefined && atMs > this.silentAt) {
      this.call.measures.push({ kind: "mute", startMs: this.silentAt, endMs: atMs });
      this.call.durationMs = Math.max(this.call.durationMs, atMs);
      this.at = Math.max(this.at, atMs);
    }
    this.silentAt = undefined;
    this.schedule();
  }
  private async seal() {
    this.sealed = true;
    clearTimeout(this.timer);
    this.timer = undefined;
    await this.pending;
  }
  async abandon() {
    await this.seal();
    this.buffer.length = 0;
  }
  async finish(elapsedMs: number, complete: boolean) {
    await this.seal();
    this.call.durationMs = Math.max(this.call.durationMs, Math.round(elapsedMs));
    if (complete)
      this.call.turns = alignTurns(this.silentAt === undefined ? this.call : this.snapshot());
    this.call.status =
      complete && !this.call.gaps.some((g) => g.track !== "camera") ? "complete" : "partial";
    this.failure = false;
    await this.flush();
    if (this.failure) throw new Error("Save failed");
    return this.snapshot();
  }
}
