import type { Progress, Turn } from "../conversation/api";
import { Dialogue, type LiveAnswer } from "./dialogue";
import { ClipStream } from "./media";
import { connect, createConnection } from "./offer";
import { type EventData, Timeline } from "./timeline";
import type { Preview } from "./video";

const failed = "OpenAI could not reply.";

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
  private dialogue?: Dialogue;
  private answer?: LiveAnswer;
  private saving = Promise.resolve();
  answers = 0;
  recordedMs = 0;
  videoMs = 0;

  private id: number;
  constructor(id: number, video: boolean) {
    this.id = id;
    const track = this.stream.destination.stream.getAudioTracks()[0];
    if (!track) throw failed;
    this.rtc.addTrack(track);
    // Negotiating video never opens the camera.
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
        if (this.message) this.message(data);
        else if (this.dialogue) this.dialogue.event(data);
        else this.answer?.event(data, Math.round(performance.now() - this.started));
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
    this.stopListening();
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
    this.started = await connect(
      this.rtc,
      this.id,
      !!this.camera,
      this.lifetime.signal,
      (callback) => (this.message = callback),
    );
  }

  listen(preview: Preview | undefined, partner: (throughMs: number) => Promise<void>) {
    this.lifetime.signal.throwIfAborted();
    this.stopListening();
    this.speaker.muted = false;
    const dialogue: Dialogue = new Dialogue(
      this.stream.feed(preview && this.camera ? { ...preview, sender: this.camera } : undefined),
      () => Math.round(performance.now() - this.started),
      (answer) => {
        // Only one answer can be verified at a time, even across mute and unmute.
        this.saving = this.saving.then(async () => {
          if (this.dialogue !== dialogue) return;
          this.answer = answer;
          try {
            await partner(answer.throughMs);
          } finally {
            this.answer = undefined;
          }
        });
        return this.saving;
      },
      this.answer,
    );
    this.dialogue = dialogue;
    return dialogue;
  }

  stopListening() {
    if (this.dialogue) {
      this.videoMs += this.dialogue.videoMs;
      this.dialogue.stop();
    }
    this.dialogue = undefined;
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
      if (turn.kind === "feedback") this.speaker.muted = true;
    }
  }

  private async exchange(turn: Turn, receive?: (event: Progress) => void) {
    if (turn.kind === "opening") await this.connect();
    if (turn.kind === "audio") {
      const answer = this.answer;
      if (!answer) throw failed;
      const reply = await answer.result(turn.id, this.lifetime.signal, receive);
      this.recordedMs += answer.duration;
      this.answers++;
      return reply;
    }
    this.stopListening();
    const signal = this.lifetime.signal;
    signal.throwIfAborted();
    const now = () => Math.round(performance.now() - this.started);
    const review = turn.kind === "feedback";
    const timeline = new Timeline();
    this.message = (event) => {
      if (!review && event.type === "session.input_transcript.delta") {
        if (this.dialogue?.event(event) === "input") {
          this.message = undefined;
          timeline.finish();
        }
        return;
      }
      timeline.receive(event, now(), review, !!this.speaker.srcObject, receive);
    };
    try {
      timeline.waitForReply(now());
      this.speaker.muted = review;
      if (review)
        this.send(
          "Review " +
            this.answers +
            ". Speak the complete private review now in the required field order. Finish with End review.",
        );
      else this.send("Open. Ask your first question now.");
      await timeline.done;
      return { text: timeline.output.trim() };
    } finally {
      timeline.stop();
    }
  }
}
