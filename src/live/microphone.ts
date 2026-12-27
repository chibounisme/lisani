import { invoke } from "@tauri-apps/api/core";
import { audio, type Meter } from "../desktop";
import { errorCode } from "../i18n/errors";
import type { Chunk, Feed } from "./feed";
import type { ClipStream } from "./media";
import type { LiveChunk, LiveEvents } from "./session";

const interrupted = errorCode("interruptedTake");

type Run = {
  feed: Feed;
  playback: LiveChunk[];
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

function reference(run: Run) {
  const origin = run.offset;
  if (origin === undefined || !run.playback.length) return {};
  return {
    playback: run.playback.splice(0).map(({ atMs, data }) => ({ atMs: atMs - origin, data })),
  };
}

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

  reference(part: LiveChunk) {
    if (part.track !== "partner" || !this.run) return;
    const { playback } = this.run;
    if (playback.length === 12) playback.shift();
    playback.push(part);
  }

  async start(deviceId: string | null) {
    if (this.run) return;
    const run: Run = {
      feed: this.stream.feed(),
      playback: [],
      duration: 0,
      lastTime: -1,
      lastChange: 0,
    };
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
      ...reference(run),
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
    const advancing = time !== null && time > run.lastTime && live.audio.length > 0;
    // One delayed IPC response can still contain fresh samples. Keep the
    // stall guard when the sample clock freezes or native audio falls behind.
    const fresh =
      advancing &&
      capturedMs !== undefined &&
      run.offset !== undefined &&
      Number.isSafeInteger(capturedMs) &&
      Math.abs(run.offset + capturedMs - now) < 250 &&
      Math.abs(capturedMs - time) < 250;
    if (
      !canCapture() ||
      meter.interrupted ||
      time === null ||
      !Number.isFinite(time) ||
      time < run.lastTime ||
      (!fresh && now - run.lastChange > 500)
    )
      throw interrupted;
    // Silence still carries PCM. A changing meter alone can't reach Live.
    if (advancing) run.lastChange = now;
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
    const tail = invoke<Chunk>("stop_live_input", {
      liveId: this.id,
      recordingId: run.recording,
      ...reference(run),
    });
    const [result] = await Promise.allSettled([tail, run.polling]);
    if (result.status === "fulfilled") {
      if (result.value?.audio) this.archive(run, result.value.audio);
      return;
    }
    this.gap(run);
    await audio.cancel().catch(() => {});
  }
}
