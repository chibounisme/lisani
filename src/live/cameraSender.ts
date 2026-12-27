import { SHARED_FRAME_MS, videoProgress } from "./video";

type State = "attaching" | "live" | "delayed" | "closed";

// Capture and replay keep their own clock. The encoder can wait for additional
// canvas paints, and a closing peer may never resolve replaceTrack(null).
export class CameraSender {
  private state: State = "attaching";
  private track?: MediaStreamTrack;
  private attached = false;
  private since: number;
  private checkAt = 0;
  private sequence = 0;
  private count?: number;
  private moving = false;
  private sender: RTCRtpSender;
  private clock: () => number;
  private change: (live: boolean, delayed: boolean) => void;

  constructor(
    sender: RTCRtpSender,
    clock: () => number,
    change: (live: boolean, delayed: boolean) => void,
  ) {
    this.sender = sender;
    this.clock = clock;
    this.change = change;
    this.since = clock();
  }

  private update(next: State) {
    if (this.state === "closed" || this.state === next) return;
    this.state = next;
    this.change(next === "live", next === "delayed");
  }

  async attach(canvas: HTMLCanvasElement) {
    try {
      this.track = canvas.captureStream(1000 / SHARED_FRAME_MS).getVideoTracks()[0];
      if (!this.track) return this.update("delayed");
      await this.sender.replaceTrack(this.track);
      if (this.state === "closed") return;
      this.attached = true;
      this.since = this.clock();
      this.update("live");
    } catch {
      this.update("delayed");
    }
  }

  check() {
    const now = this.clock();
    if (this.state === "closed" || now < this.checkAt) return;
    this.checkAt = now + 1000;
    if (!this.attached) {
      if (now - this.since >= 8000) this.update("delayed");
      return;
    }
    if (this.track?.readyState === "ended") return this.update("delayed");
    const token = ++this.sequence;
    void videoProgress(this.sender)
      .then((count) => {
        if (this.state === "closed" || token !== this.sequence || count === undefined) return;
        if (this.count !== undefined && count > this.count) {
          this.since = now;
          this.moving = true;
          this.update("live");
        } else if (now - this.since >= (this.moving ? 3000 : 8000)) this.update("delayed");
        this.count = count;
      })
      .catch(() => {});
  }

  stop() {
    this.update("closed");
    this.track?.stop();
    try {
      void this.sender.replaceTrack(null).catch(() => {});
    } catch {
      // The native camera and the stopped track can be released even if the peer has closed.
    }
  }
}
