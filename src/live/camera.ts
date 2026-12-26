import { invoke } from "@tauri-apps/api/core";
import type { LiveEvents } from "./session";
import { decode, type Frame, videoProgress } from "./video";

type Share = {
  canvas: HTMLCanvasElement;
  recordingId: number;
  offset: () => number | undefined;
  ready: (active: boolean) => void;
  track?: MediaStreamTrack;
  timer?: ReturnType<typeof setTimeout>;
  watchdog?: ReturnType<typeof setTimeout>;
  since?: number;
  previous?: number;
  checkAt: number;
  sent?: number;
  lastSent?: number;
};

export class Camera {
  private id: number;
  private sender: RTCRtpSender;
  private clock: () => number;
  private events: LiveEvents;
  private sharing: (active: boolean) => void;
  private current?: Share;
  private stopping = Promise.resolve();
  durationMs = 0;

  constructor(
    id: number,
    sender: RTCRtpSender,
    clock: () => number,
    events: LiveEvents,
    sharing: (on: boolean) => void,
  ) {
    this.id = id;
    this.sender = sender;
    this.clock = clock;
    this.events = events;
    this.sharing = sharing;
  }

  async start(canvas: HTMLCanvasElement, recordingId: number, offset: () => number | undefined) {
    if (this.current) return this.current.since !== undefined;
    return new Promise<boolean>((ready) => {
      const share: Share = { canvas, recordingId, offset, ready, checkAt: 0 };
      this.current = share;
      void this.open(share).catch(() => this.fail(share));
    });
  }

  private async open(share: Share) {
    await this.stopping;
    if (this.current !== share) return;
    const enabled = await invoke<boolean>("camera_access", {
      id: this.id,
      recordingId: share.recordingId,
      confirmed: true,
    });
    if (this.current !== share) return;
    if (!enabled || !share.canvas.isConnected) return this.stop();
    this.watch(share);
    await this.frame(share);
  }

  private watch(share: Share) {
    clearTimeout(share.watchdog);
    share.watchdog = setTimeout(() => this.fail(share), 3000);
  }

  private async checkSender(share: Share) {
    const count = await videoProgress(this.sender);
    if (this.current !== share || count === undefined) return;
    const now = this.clock();
    if (share.sent === undefined || count > share.sent) share.lastSent = now;
    else if (share.lastSent !== undefined && now - share.lastSent > 3000) return this.fail(share);
    share.sent = count;
  }

  private async frame(share: Share) {
    const { canvas, recordingId } = share;
    const frame = await invoke<Frame | null>("camera_frame", { id: this.id, recordingId });
    if (this.current !== share) return;
    if (!canvas.isConnected || share.track?.readyState === "ended") return this.fail(share);
    const offset = share.offset();
    if (frame && offset !== undefined) {
      const atMs = frame.atMs + offset;
      if (!Number.isSafeInteger(atMs) || atMs < 0) return this.fail(share);
      if (share.previous === undefined || atMs > share.previous) {
        const image = await decode(frame);
        if (this.current !== share) return;
        const brush = canvas.getContext("2d");
        if (!brush || !canvas.isConnected) return this.fail(share);
        brush.drawImage(image, 0, 0, canvas.width, canvas.height);
        if (!share.track) {
          const track = canvas.captureStream(12.5).getVideoTracks()[0];
          if (!track) return this.fail(share);
          share.track = track;
          await this.sender.replaceTrack(track);
          if (this.current !== share) return;
          share.since = this.clock();
          this.events.video(true);
          this.sharing(true);
          share.ready(true);
        }
        if (share.previous !== undefined && atMs - share.previous > 350) {
          this.events.gap({
            track: "camera",
            startMs: share.previous,
            endMs: atMs,
            reason: "frames",
          });
        }
        share.previous = atMs;
        this.events.chunk({ track: "camera", atMs, durationMs: 0, data: frame.jpeg });
        this.watch(share);
        if (this.clock() >= share.checkAt) {
          share.checkAt = this.clock() + 1000;
          void this.checkSender(share).catch(() => {});
        }
      }
    }
    if (this.current === share) {
      share.timer = setTimeout(() => void this.frame(share).catch(() => this.fail(share)), 40);
    }
  }

  private fail(share: Share) {
    if (this.current !== share) return;
    const startMs = share.previous ?? Math.max(0, this.clock() - 1);
    this.events.gap({
      track: "camera",
      startMs,
      endMs: Math.max(startMs + 1, this.clock()),
      reason: "camera",
    });
    void this.stop();
  }

  stop() {
    const share = this.current;
    if (!share) return this.stopping;
    this.current = undefined;
    share.ready(false);
    clearTimeout(share.timer);
    clearTimeout(share.watchdog);
    share.track?.stop();
    const { canvas } = share;
    canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    if (share.since !== undefined) {
      this.durationMs += Math.max(0, this.clock() - share.since);
      this.sharing(false);
    }
    this.events.video(false);
    this.stopping = Promise.allSettled([
      invoke("camera_access", { id: this.id, recordingId: share.recordingId, confirmed: false }),
      this.sender.replaceTrack(null),
    ]).then(() => {});
    return this.stopping;
  }
}
