import { invoke } from "@tauri-apps/api/core";
import { CameraSender } from "./cameraSender";
import type { LiveEvents } from "./session";
import { encodeFrame, type Frame, previewSize, SHARED_FRAME_MS, unpack } from "./video";

const OPEN_TIMEOUT = 12_000;
const FIRST_FRAME_TIMEOUT = 8_000;
const STALL_TIMEOUT = 3_000;
const STOP_TIMEOUT = 1_000;
const PREVIEW_MS = 1000 / 60;

// Native capture rejects stale attempts. A lost stop reply must not block a restart or hang-up.
async function waitForStop(pending: Promise<unknown>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, STOP_TIMEOUT);
  });
  await Promise.race([pending, timeout]);
  clearTimeout(timer);
}

type Share = {
  canvas: HTMLCanvasElement;
  recordingId: number;
  offset: () => number | undefined;
  ready: (active: boolean) => void;
  requested: number;
  attempt: number;
  link?: CameraSender;
  paint?: number;
  watchdog?: ReturnType<typeof setTimeout>;
  since?: number;
  previous?: number;
  saved?: number;
};

export class Camera {
  private id: number;
  private sender: RTCRtpSender;
  private clock: () => number;
  private events: LiveEvents;
  private sharing: (active: boolean) => void;
  private current?: Share;
  private attempt = 0;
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

  async permission(recordingId: number, signal: AbortSignal) {
    await this.stopping;
    signal.throwIfAborted();
    return invoke<"ready" | "granted" | "denied" | "unavailable">("request_camera_permission", {
      id: this.id,
      recordingId,
      confirmed: true,
    });
  }

  async start(canvas: HTMLCanvasElement, recordingId: number, offset: () => number | undefined) {
    if (this.current) return this.current.previous !== undefined;
    return new Promise<boolean>((ready) => {
      const share: Share = {
        canvas,
        recordingId,
        offset,
        ready,
        attempt: ++this.attempt,
        requested: this.clock(),
      };
      this.current = share;
      this.watch(share, OPEN_TIMEOUT);
      void this.open(share).catch(() => this.fail(share));
    });
  }

  private async open(share: Share) {
    await this.stopping;
    if (this.current !== share) return;
    const enabled = await invoke<boolean>("camera_access", {
      id: this.id,
      recordingId: share.recordingId,
      attempt: share.attempt,
      confirmed: true,
    });
    if (this.current !== share) return;
    if (!enabled || !share.canvas.isConnected) return this.stop();
    this.watch(share, FIRST_FRAME_TIMEOUT);
    await this.frame(share, performance.now());
  }

  private watch(share: Share, timeout: number) {
    clearTimeout(share.watchdog);
    share.watchdog = setTimeout(() => this.fail(share), timeout);
  }

  private attach(share: Share) {
    this.events.video(true);
    const { canvas } = share;
    if (this.current !== share || !canvas.isConnected || canvas.hidden) {
      this.fail(share);
      return false;
    }
    share.link = new CameraSender(this.sender, this.clock, (live, delayed) => {
      this.events.videoDelayed?.(delayed);
      if (live === (share.since !== undefined)) return;
      if (share.since !== undefined) this.durationMs += Math.max(0, this.clock() - share.since);
      share.since = live ? this.clock() : undefined;
      this.sharing(live);
    });
    void share.link.attach(canvas);
    share.ready(true);
    return true;
  }

  private async frame(share: Share, due: number) {
    const { canvas, recordingId, attempt } = share;
    const bytes = await invoke<ArrayBuffer | number[]>("camera_frame", {
      id: this.id,
      recordingId,
      attempt,
    });
    if (this.current !== share) return;
    if (!canvas.isConnected) return this.fail(share);
    const frame = unpack(bytes);
    const offset = share.offset();
    if (frame && offset !== undefined) {
      const atMs = frame.atMs + offset;
      if (!Number.isSafeInteger(atMs) || atMs < 0) return this.fail(share);
      if (share.previous === undefined || atMs > share.previous) {
        await this.draw(share, atMs, frame);
      }
    }
    if (this.current !== share) return;
    // Keep a single pull in flight. On faster displays skip spare refreshes without
    // adding IPC and image decoding time to the next frame's deadline.
    const next = due + PREVIEW_MS;
    const paint = (time: number) => {
      if (this.current !== share) return;
      if (time + 1 < next) share.paint = requestAnimationFrame(paint);
      else
        void this.frame(share, time - next >= PREVIEW_MS ? time : next).catch(() =>
          this.fail(share),
        );
    };
    share.paint = requestAnimationFrame(paint);
  }

  private async draw(share: Share, atMs: number, frame: Frame) {
    const image = await createImageBitmap(new Blob([frame.jpeg], { type: "image/jpeg" })).catch(
      () => undefined,
    );
    // Only successful draws renew the watchdog. A bad JPEG can be skipped.
    if (!image) return;
    try {
      if (this.current !== share) return;
      const { canvas } = share;
      if (!share.link) previewSize(canvas, image);
      const brush = canvas.getContext("2d");
      if (!brush || !canvas.isConnected) return this.fail(share);
      brush.drawImage(image, 0, 0, canvas.width, canvas.height);
    } finally {
      image.close();
    }
    if (!share.link && !this.attach(share)) return;
    share.previous = atMs;
    this.save(share, atMs, frame);
    this.watch(share, STALL_TIMEOUT);
    share.link?.check();
  }

  private save(share: Share, atMs: number, frame: Frame) {
    if (share.saved !== undefined) {
      if (atMs - share.saved < SHARED_FRAME_MS) return;
      if (atMs - share.saved > 350) {
        this.events.gap({
          track: "camera",
          startMs: share.saved + 1,
          endMs: atMs,
          reason: "frames",
        });
      }
    }
    share.saved = atMs;
    this.events.chunk({ track: "camera", atMs, durationMs: 0, data: encodeFrame(frame.jpeg) });
  }

  private fail(share: Share) {
    if (this.current !== share) return;
    const startMs = share.saved === undefined ? share.requested : share.saved + 1;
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
    if (share.paint !== undefined) cancelAnimationFrame(share.paint);
    clearTimeout(share.watchdog);
    share.link?.stop();
    const { canvas } = share;
    canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    this.events.video(false);
    const pending = Promise.allSettled([
      this.stopping,
      Promise.resolve().then(() =>
        invoke("camera_access", {
          id: this.id,
          recordingId: share.recordingId,
          attempt: share.attempt,
          confirmed: false,
        }),
      ),
    ]);
    this.stopping = waitForStop(pending);
    return this.stopping;
  }
}
