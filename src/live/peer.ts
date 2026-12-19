import type { Progress, Turn } from "../conversation/api";
import type { Frame } from "../practice/moments";
import { ClipStream } from "./media";
import { offer } from "./offer";
import { drainSpeech } from "./playback";
import { type EventData, Timeline } from "./timeline";

const failed = "OpenAI could not reply.";

function createConnection() {
  // Fail before allocating a peer or sending an offer on webviews without live audio.
  if (
    typeof RTCPeerConnection !== "function" ||
    typeof MediaStream !== "function" ||
    typeof Audio !== "function" ||
    typeof AudioContext !== "function" ||
    typeof AudioContext.prototype.createMediaStreamDestination !== "function"
  )
    throw "Live audio is unavailable. Check for system updates.";
  return new RTCPeerConnection();
}

export class LivePeer {
  private rtc = createConnection();
  private stream = new ClipStream();
  private events = this.rtc.createDataChannel("oai-events");
  private speaker = new Audio();
  private camera?: RTCRtpSender;
  private lifetime = new AbortController();
  private started = 0;
  onDisconnect?: (cause: string) => void;
  private message?: (data: EventData) => void;
  private cue = 0;
  answers = 0;
  recordedMs = 0;
  videoMs = 0;

  private id: number;
  private preview: boolean;
  constructor(id: number, video: boolean, preview: boolean) {
    this.id = id;
    this.preview = preview;
    const track = this.stream.destination.stream.getAudioTracks()[0];
    if (!track) throw failed;
    this.rtc.addTrack(track);
    if (video) this.camera = this.rtc.addTransceiver("video", { direction: "sendonly" }).sender;
    this.speaker.muted = true;
    this.rtc.ontrack = (event) => {
      if (event.track.kind !== "audio" || this.lifetime.signal.aborted) return;
      this.speaker.srcObject = new MediaStream([event.track]);
      void this.speaker
        .play()
        .catch(() => this.close("Can’t play audio. Check your output device."));
    };
    this.rtc.onconnectionstatechange = () => {
      if (this.rtc.connectionState === "failed") this.close(failed);
    };
    this.events.onclose = () => this.close(failed);
    this.events.onmessage = (event) => {
      try {
        const data: EventData = JSON.parse(event.data);
        if (data.type === "session.closed") {
          this.message?.(data);
          this.close(failed);
          return;
        }
        if (data.type === "session.delegation.created") return this.close(failed);
        if (data.type === "error" || data.type === "session.ended" || data.type === "session.error")
          return this.close(failed);
        this.message?.(data);
      } catch {
        this.close(failed);
      }
    };
    window.addEventListener("pagehide", this.leave);
  }

  private leave = () => this.close();
  async finish() {
    if (this.events.readyState === "open" && !this.lifetime.signal.aborted) {
      this.speaker.muted = true;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 1500);
        this.message = (event) => {
          if (event.type === "session.closed") {
            clearTimeout(timer);
            resolve();
          }
        };
        this.events.send(JSON.stringify({ type: "session.close", event_id: "end" }));
      }).finally(() => this.close());
    } else this.close();
  }

  close(reason = "This conversation has ended.") {
    if (this.lifetime.signal.aborted) return;
    const unexpected = !this.message && reason === failed;
    this.lifetime.abort(reason);
    this.message = undefined;
    this.speaker.pause();
    this.speaker.srcObject = null;
    this.stream.close();
    this.rtc.close();
    window.removeEventListener("pagehide", this.leave);
    if (unexpected) this.onDisconnect?.(reason);
  }

  private async connect() {
    await this.stream.resume();
    const rtc = this.rtc;
    const sdp = await offer(rtc, this.id, !!this.camera, this.lifetime.signal);
    const ready = new Promise<void>((resolve) => {
      this.message = (event) => {
        if (event.type !== "session.started") return;
        if (
          event.session?.model &&
          !/^gpt-live-1\.2(?:-\d{4}-\d{2}-\d{2})?$/.test(event.session.model)
        )
          return this.close(failed);
        this.started = performance.now();
        resolve();
      };
    });
    await rtc.setRemoteDescription({ type: "answer", sdp });
    await ready;
  }

  // The data channel and RTP have independent delivery schedules. Wait for the
  // numbered cue before starting the clip, then rebase our estimate on the server clock.
  private async prepareAnswer() {
    const eventId = `cue_${this.cue + 1}`;
    const signal = this.lifetime.signal;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => this.close(failed), 8000);
      const abort = () => {
        clearTimeout(timer);
        reject(signal.reason);
      };
      signal.addEventListener("abort", abort, { once: true });
      this.message = (event) => {
        if (
          event.type !== "session.instructions.appended" ||
          event.client_event_id !== eventId ||
          typeof event.end_ms !== "number" ||
          !Number.isFinite(event.end_ms) ||
          event.end_ms < 0
        )
          return;
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        this.started = performance.now() - event.end_ms;
        resolve();
      };
      this.send(
        `Begin answer ${this.answers + 1}. ${this.camera ? "Camera frames present." : "No camera."} Listen silently until Finish answer.`,
      );
    });
  }

  private send(content: string) {
    this.events.send(
      JSON.stringify({
        type: "session.instructions.append",
        event_id: `cue_${++this.cue}`,
        delegation_id: null,
        content,
      }),
    );
  }

  async request(turn: Turn, receive?: (event: Progress) => void) {
    const signal = this.lifetime.signal;
    signal.throwIfAborted();
    const deadline = setTimeout(
      () => this.close(failed),
      turn.kind === "audio" ? 165000 : turn.kind === "feedback" ? 90000 : 35000,
    );
    let cancel = () => {};
    const stopped = new Promise<never>((_, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener("abort", cancel, { once: true });
    });
    try {
      return await Promise.race([this.exchange(turn, receive), stopped]);
    } catch (cause) {
      this.close();
      throw cause;
    } finally {
      signal.removeEventListener("abort", cancel);
      clearTimeout(deadline);
      this.message = undefined;
      this.speaker.muted = true;
    }
  }

  private async exchange(turn: Turn, receive?: (event: Progress) => void) {
    if (turn.kind === "opening") await this.connect();
    const signal = this.lifetime.signal;
    signal.throwIfAborted();
    const now = () => Math.round(performance.now() - this.started);
    const review = turn.kind === "feedback";
    const timeline = new Timeline();
    let frames: Frame[] = [];
    const listen = () => {
      this.message = (event) =>
        timeline.receive(event, now(), review, !!this.speaker.srcObject, receive);
    };
    try {
      if (turn.kind === "audio") {
        await this.prepareAnswer();
        signal.throwIfAborted();
        listen();
        let duration = 0;
        frames = await this.stream.send(
          turn.id,
          this.camera,
          (ms) => {
            duration = ms;
            timeline.startClip(now(), ms);
            this.recordedMs += ms;
            this.answers++;
          },
          signal,
        );
        if (frames.length) this.videoMs += Math.min(duration, (frames.at(-1)?.atMs ?? 0) + 200);
      } else listen();
      signal.throwIfAborted();
      timeline.waitForReply(now());
      this.speaker.muted = review;
      if (review)
        this.send(
          "Review " +
            this.answers +
            ". Speak the complete private review now in the required field order. Finish with End review.",
        );
      else if (turn.kind === "opening")
        this.send(
          this.preview ? "Preview. Say the greeting now." : "Open. Ask your first question now.",
        );
      else this.send(`Finish answer ${this.answers}. Camera off. Respond in role now.`);
      await timeline.done;
      if (!review) await drainSpeech(this.rtc, signal);
      return { text: timeline.output.trim(), segments: timeline.segments(), frames };
    } finally {
      timeline.stop();
    }
  }
}
