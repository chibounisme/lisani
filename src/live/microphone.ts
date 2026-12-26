import { invoke } from "@tauri-apps/api/core";
import { audio, type Meter } from "../desktop";
import type { Chunk, Feed } from "./feed";
import type { ClipStream } from "./media";
import type { LiveEvents } from "./session";

const interrupted = "Recording interrupted. Review the audio that was captured.";

type Run = {
  feed: Feed;
  opened?: Promise<string>;
  cancelled?: () => void;
  recording?: number;
  timer?: ReturnType<typeof setTimeout>;
  polling?: Promise<void>;
  offset?: number;
  duration: number;
  lastTime: number;
  lastChange: number;
};

function canCapture() {
  return navigator.onLine && !document.hidden && document.hasFocus();
}

export class Microphone {
  private id: number;
  private stream: ClipStream;
  private clock: () => number;
  private events: LiveEvents;
  private pause: () => void;
  private run?: Run;
  private stopping = Promise.resolve();
  private endMs = 0;
  recordedMs = 0;

  constructor(
    id: number,
    stream: ClipStream,
    clock: () => number,
    events: LiveEvents,
    pause: () => void,
  ) {
    this.id = id;
    this.stream = stream;
    this.clock = clock;
    this.events = events;
    this.pause = pause;
  }

  get recording() {
    return this.run?.recording;
  }

  get offset() {
    return this.run?.offset;
  }

  async start(deviceId: string | null) {
    if (this.run) return;
    const run: Run = { feed: this.stream.feed(), duration: 0, lastTime: -1, lastChange: 0 };
    this.run = run;
    try {
      await this.stopping;
      if (this.run !== run) return;
      if (!canCapture()) throw interrupted;
      // Device latency must never backdate a new recording into a mute.
      this.endMs = Math.max(this.endMs, this.clock());
      run.opened = invoke<string>("start_recording", {
        deviceId,
        liveId: this.id,
      });
      await Promise.race([
        run.opened,
        new Promise<void>((resolve) => {
          run.cancelled = resolve;
        }),
      ]);
      run.cancelled = undefined;
      if (this.run !== run) return;
      const first = await audio.meter();
      if (this.run !== run) return;
      run.recording = first.recordingId;
      run.lastChange = this.clock();
      run.polling = this.poll(run);
      await run.polling;
    } catch (reason) {
      if (this.run !== run) return;
      await this.stop();
      throw reason;
    }
  }

  private archive(run: Run, data: string) {
    if (!data) return;
    const size = (data.length * 3) / 4 - (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0);
    if (!size || size % 32 !== 0) throw interrupted;
    const durationMs = size / 32;
    // Anchor once per device, then use the sample clock even if polls arrive in bursts.
    run.offset ??= Math.max(this.endMs, this.clock() - durationMs);
    const atMs = run.offset + run.duration;
    run.duration += durationMs;
    this.endMs = atMs + durationMs;
    this.recordedMs += durationMs;
    this.events.chunk({ track: "you", atMs, durationMs, data });
  }

  private async poll(run: Run) {
    const sentAt = this.clock();
    const { live, capturedMs, ...meter } = await invoke<
      Meter & { live: Chunk; capturedMs?: number }
    >("meter", {
      liveId: this.id,
      recordingId: run.recording,
      confirmed: true,
    });
    if (meter.recordingId !== run.recording || !live) throw interrupted;
    if (
      run.offset === undefined &&
      capturedMs !== undefined &&
      Number.isSafeInteger(capturedMs) &&
      capturedMs >= 0
    ) {
      // Map the native first-sample clock to the midpoint of the first poll.
      run.offset = Math.max(this.endMs, Math.round((sentAt + this.clock()) / 2) - capturedMs);
    }
    const first = !run.duration;
    // A poll may already own the last complete PCM blocks when mute starts.
    this.archive(run, live.audio);
    if (this.run !== run) return;
    const time = meter.analyzedMs;
    const now = this.clock();
    if (
      !canCapture() ||
      meter.interrupted ||
      time === null ||
      !Number.isFinite(time) ||
      time < run.lastTime ||
      now - run.lastChange > 500
    )
      throw interrupted;
    // Silence still carries PCM. A changing meter alone can't reach Live.
    if (time > run.lastTime && live.audio) run.lastChange = now;
    run.lastTime = time;
    run.feed.push(live);
    // Only a successful first packet can end a mute. Its samples predate this poll.
    if (first && run.duration && run.offset !== undefined) this.events.inputStarted?.(run.offset);
    this.events.level(meter);
    if (this.run !== run) return;
    run.timer = setTimeout(() => {
      run.polling = this.poll(run).catch(() => {
        if (this.run !== run) return;
        this.gap(run);
        this.pause();
      });
    }, 20);
  }

  private gap(run: Run) {
    const startMs = Math.max(this.endMs, run.lastChange);
    this.events.gap({
      track: "you",
      startMs,
      endMs: Math.max(startMs + 1, this.clock()),
      reason: "input",
    });
  }

  stop(): Promise<void> {
    const run = this.run;
    if (!run) return this.stopping;
    this.run = undefined;
    run.cancelled?.();
    clearTimeout(run.timer);
    run.feed.stop();
    if (run.opened) this.stopping = this.drain(run, run.opened);
    return this.stopping;
  }

  private async drain(run: Run, opened: Promise<string>) {
    if (run.recording === undefined) {
      // Cancel native permission/start immediately, including an IPC request still in flight.
      const cancelled = await audio.cancel().then(
        () => true,
        () => false,
      );
      if (cancelled) return;
      const started = await opened.then(
        () => true,
        () => false,
      );
      if (started) await audio.cancel().catch(() => this.gap(run));
      return;
    }
    const tail = invoke<Chunk>("stop_live_input", { liveId: this.id, recordingId: run.recording });
    const [result] = await Promise.allSettled([tail, run.polling]);
    if (result.status === "fulfilled") {
      if (result.value?.audio) this.archive(run, result.value.audio);
      return;
    }
    this.gap(run);
    await audio.cancel().catch(() => {});
  }
}
