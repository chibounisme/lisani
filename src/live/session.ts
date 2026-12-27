import { invoke } from "@tauri-apps/api/core";
import type { Scene, Setup } from "../conversation/api";
import type { Meter } from "../desktop";
import { errorCode } from "../i18n/errors";
import { Camera } from "./camera";
import { Connection } from "./connection";
import { Microphone } from "./microphone";

export type Caption = {
  speaker: "you" | "partner";
  startMs: number;
  endMs: number;
  text: string;
  eventId?: string;
};
export type LiveChunk = {
  track: "you" | "partner" | "camera";
  atMs: number;
  durationMs: number;
  data: string;
};
export type LiveGap = {
  track: LiveChunk["track"];
  startMs: number;
  endMs: number;
  reason: string;
};

export type LiveEvents = {
  caption(event: Caption): void;
  chunk(event: LiveChunk): void;
  inputStarted?(atMs: number): void;
  level(meter: Meter): void;
  gap(event: LiveGap): void;
  error(reason: string): void;
  video(active: boolean): void;
  videoDelayed?(delayed: boolean): void;
  paused?(): void;
  speaking?(active: boolean): void;
  partnerAudio?(startMs: number, endMs: number): void;
};

const ended = errorCode("callEnded");

export class LiveSession {
  private setup: Setup;
  private scene: Scene;
  private events: LiveEvents;
  private native?: Promise<number>;
  private connection?: Connection;
  private input?: Microphone;
  private preview?: Camera;
  private closing?: Promise<void>;
  private paused = false;
  private device: string | null = null;
  private ready = false;

  constructor(setup: Setup, scene: Scene, events: LiveEvents) {
    this.setup = setup;
    this.scene = scene;
    this.events = events;
  }

  get cameraAvailable() {
    return !!this.preview && !this.closing;
  }

  get usageId() {
    return this.connection?.usageId;
  }

  get elapsedMs() {
    return this.connection?.elapsedMs ?? 0;
  }

  private fail = (reason: string) => {
    if (this.closing) return;
    const notify = this.ready;
    if (notify || this.input) void this.close().catch(() => {});
    if (notify) this.events.error(reason);
  };

  private pause = () => {
    if (this.closing || this.paused) return;
    void this.mute(true).catch(() => this.fail(ended));
    this.events.paused?.();
  };

  async start(device: string | null) {
    if (this.native || this.closing) throw ended;
    this.device = device;
    this.native = invoke<number>("begin_conversation", {
      setup: this.setup,
      scene: this.scene,
      confirmed: true,
    });
    try {
      const id = await this.native;
      if (this.closing) throw ended;
      const connection = new Connection(
        {
          ...this.events,
          chunk: (part) => {
            this.input?.reference(part);
            this.events.chunk(part);
          },
        },
        this.fail,
      );
      this.connection = connection;
      await connection.start(id);
      if (this.closing) throw ended;
      const clock = () => this.elapsedMs;
      this.input = new Microphone(id, connection.stream, clock, this.events, this.pause);
      const sender = connection.video;
      if (sender) {
        this.preview = new Camera(id, sender, clock, this.events, (on) => connection.sharing(on));
      }
      if (!this.paused) {
        try {
          await this.input.start(this.device);
        } catch {
          connection.check();
          this.pause();
        }
      }
      if (this.closing) throw ended;
      connection.check();
      this.ready = true;
    } catch (error) {
      await this.close().catch(() => {});
      throw error;
    }
  }

  async mute(paused: boolean) {
    if (this.closing) return;
    this.paused = paused;
    if (paused) {
      await Promise.all([this.preview?.stop(), this.input?.stop()]);
      return;
    }
    await this.connection?.stream.resume();
    if (!this.paused && !this.closing) await this.input?.start(this.device);
  }

  async requestCameraPermission(signal: AbortSignal) {
    const id = this.input?.recording;
    if (!this.preview || this.closing || this.paused || id === undefined) return "unavailable";
    return this.preview.permission(id, signal);
  }

  async camera(canvas: HTMLCanvasElement | null): Promise<boolean> {
    if (!this.preview || this.closing) return false;
    if (!canvas) {
      await this.preview.stop();
      return false;
    }
    const id = this.input?.recording;
    if (this.paused || id === undefined) return false;
    return this.preview.start(canvas, id, () => this.input?.offset);
  }

  async switchMic(device: string | null) {
    this.device = device;
    if (this.closing || this.paused || !this.input) return;
    await Promise.all([this.preview?.stop(), this.input.stop()]);
    if (!this.closing && !this.paused) await this.input.start(device);
  }

  close(): Promise<void> {
    this.closing ??= this.finish();
    return this.closing;
  }

  private async finish() {
    this.ready = false;
    const results = await Promise.allSettled([
      this.preview?.stop(),
      this.input?.stop(),
      this.connection?.close(),
    ]);
    const id = await this.native?.catch(() => undefined);
    if (id !== undefined) {
      await invoke("end_conversation", {
        id,
        usage: { elapsedMs: this.elapsedMs, snapshot: this.connection?.metering },
        recordedMs: this.input?.recordedMs ?? 0,
        videoMs: this.preview?.durationMs ?? 0,
      });
    }
    for (const result of results) if (result.status === "rejected") throw result.reason;
  }
}
