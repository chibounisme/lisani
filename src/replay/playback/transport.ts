import type { Range, Take } from "../../records/call";
import { rate } from "../../records/pcm";
import { type AudioGap, type Recording, readMix } from "./mix";

export type Position = {
  at: number;
  playing: boolean;
  failed?: boolean;
  take?: Take;
  gap?: AudioGap;
};
type Playback = {
  context: AudioContext;
  start: number;
  end: number;
  queued: number;
  zero?: number;
  timer?: ReturnType<typeof setTimeout>;
  wake?: () => void;
  take?: Take;
  gaps: AudioGap[];
  failed?: boolean;
};
const windowMs = 5000;
const aheadMs = 1700;
const noticeMs = 2000;

export class Transport {
  private change: (position: Position) => void;
  private active?: Playback;
  private context?: AudioContext;
  private sources = new Set<AudioBufferSourceNode>();

  constructor(change: (position: Position) => void) {
    this.change = change;
  }
  private stop() {
    const run = this.active;
    this.active = undefined;
    clearTimeout(run?.timer);
    run?.wake?.();
    for (const source of this.sources) {
      source.onended = null;
      source.stop();
      source.disconnect();
    }
    this.sources.clear();
  }
  private at({ context, start, queued, zero }: Playback) {
    if (zero === undefined) return start;
    const elapsed = Math.max(0, Math.round((context.currentTime - zero) * 1000));
    return Math.min(queued, start + elapsed);
  }
  private position(run: Playback, playing: boolean): Position {
    const at = this.at(run);
    const gap = run.gaps.findLast((g) => g.startMs <= at && at < g.endMs + noticeMs);
    return { at, playing, take: run.take, gap };
  }
  pause() {
    const run = this.active;
    if (!run) return;
    const position = this.position(run, false);
    this.stop();
    this.change(position);
  }
  seek(at: number, take?: Take) {
    this.stop();
    this.change({ at, playing: false, take });
  }
  close() {
    this.stop();
    void this.context?.close().catch(() => {});
    this.context = undefined;
  }

  async play(call: Recording, [start, end]: Range, take?: Take) {
    if (start >= end || start < 0 || !Number.isSafeInteger(start) || !Number.isSafeInteger(end))
      return;
    this.stop();
    let run: Playback | undefined;
    try {
      if (!this.context || this.context.state === "closed") this.context = new AudioContext();
      const context = this.context;
      run = { context, start, end, queued: start, take, gaps: [] };
      this.active = run;
      this.change({ at: start, playing: true, take });
      if (this.active !== run) return;
      await context.resume();
      if (this.active !== run) return;
      await this.queue(run, call);
    } catch {
      if (this.active !== run) return;
      const at = run ? this.at(run) : start;
      this.stop();
      this.change({ at, playing: false, failed: true, take });
    }
  }
  private tick(run: Playback) {
    if (this.active !== run) return;
    const position = this.position(run, true);
    const failed = run.failed && position.at >= run.queued;
    if (failed || position.at >= run.end) {
      if (failed) position.gap = run.gaps.find((gap) => gap.endMs > run.queued);
      this.stop();
      this.change({ ...position, playing: false, failed });
      return;
    }
    this.change(position);
    if (this.active === run) run.timer = setTimeout(() => this.tick(run), 42);
  }
  private async wait(run: Playback, ms: number) {
    if (ms <= 0) return;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, ms);
      run.wake = () => {
        clearTimeout(timer);
        resolve();
      };
    });
    run.wake = undefined;
  }
  private async queue(run: Playback, call: Recording) {
    const { context, take, end } = run;
    while (run.queued < end && this.active === run) {
      const start = run.queued;
      const stop = Math.min(start + windowMs, end);
      const { data, gaps, failed } = await readMix(call, [start, stop], take);
      if (this.active !== run) return;
      const at = this.at(run);
      run.gaps = run.gaps.filter((g) => at < g.endMs + noticeMs).concat(gaps);
      if (failed) {
        run.failed = true;
        if (start === run.start) this.tick(run);
        return;
      }
      const buffer = context.createBuffer(1, data.length, rate);
      buffer.getChannelData(0).set(data);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      source.onended = () => {
        source.disconnect();
        this.sources.delete(source);
      };
      const offset = (start - run.start) / 1000;
      // An unusually slow disk can exhaust the lookahead. Resume at the first
      // unheard sample so neither the playhead nor camera skips ahead.
      if (run.zero === undefined) run.zero = context.currentTime + 0.025;
      else if (context.currentTime > run.zero + offset) run.zero = context.currentTime - offset;
      try {
        source.start(run.zero + offset);
      } catch (error) {
        source.disconnect();
        throw error;
      }
      this.sources.add(source);
      run.queued = stop;
      if (start === run.start) this.tick(run);
      if (stop < end && this.active === run) {
        await this.wait(run, (run.zero - context.currentTime) * 1000 + stop - run.start - aheadMs);
      }
    }
  }
}
