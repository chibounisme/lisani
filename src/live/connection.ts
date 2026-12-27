import { errorCode } from "../i18n/errors";
import { Captions, type LiveMessage, PartnerCaptions } from "./captions";
import { ClipStream } from "./media";
import { createConnection, offer } from "./offer";
import { Partner } from "./partner";
import type { LiveEvents } from "./session";
import { snapshot } from "./usage";
import { videoCodecs } from "./video";

const failed = errorCode("noReply");
const ended = errorCode("callEnded");

export class Connection {
  private rtc = createConnection();
  readonly stream = new ClipStream();
  private channel = this.rtc.createDataChannel("oai-events");
  private transceiver?: RTCRtpTransceiver;
  private player: Partner;
  private events: LiveEvents;
  private captions = new Captions();
  private output: PartnerCaptions;
  private controller = new AbortController();
  private started?: number;
  private finished?: number;
  private connected?: () => void;
  private closed?: () => void;
  private acknowledged = false;
  private interrupted = false;
  private fail: (reason: string) => void;
  private updates = 0;
  usageId?: number;
  metering?: ReturnType<typeof snapshot>;

  constructor(events: LiveEvents, fail: (reason: string) => void) {
    this.events = events;
    this.output = new PartnerCaptions(
      () => this.elapsedMs,
      (part) => events.caption(part),
    );
    this.fail = fail;
    this.player = new Partner(this.stream.context, events, (reason) => this.disconnect(reason));
    this.rtc.ontrack = ({ track }) => {
      if (track.kind === "audio" && this.finished === undefined) this.player.attach(track);
    };
    this.rtc.onconnectionstatechange = () => {
      if (this.rtc.connectionState === "failed") this.disconnect();
    };
    this.channel.onmessage = ({ data }) => this.receive(data);
    this.channel.onclose = () => this.disconnect();
    window.addEventListener("pagehide", this.leave);
  }

  get elapsedMs() {
    if (this.started === undefined) return 0;
    return Math.max(0, Math.round((this.finished ?? performance.now()) - this.started));
  }

  check() {
    this.controller.signal.throwIfAborted();
  }

  get video() {
    return this.transceiver?.sender;
  }

  private leave = () => this.disconnect(ended);

  private disconnect(reason: string = failed) {
    if (this.finished !== undefined) {
      this.closed?.();
      return;
    }
    this.controller.abort(reason);
    this.fail(reason);
  }

  private receive(raw: string) {
    if (this.acknowledged) return;
    let event: LiveMessage;
    try {
      event = JSON.parse(raw);
    } catch {
      return this.disconnect();
    }
    if (!event || typeof event.type !== "string") return;
    if (event.type === "session.started" && this.started === undefined) {
      const { model, speech_eagerness, audio } = event.session ?? {};
      if (
        (model && !/^gpt-live-1\.2(?:-\d{4}-\d{2}-\d{2})?$/.test(model)) ||
        (speech_eagerness && speech_eagerness !== "low") ||
        (audio?.output?.voice && audio.output.voice !== "marin")
      )
        return this.disconnect();
      this.started = performance.now();
      this.player.start(() => this.elapsedMs);
      this.connected?.();
      return;
    }
    const final = event.type === "session.closed";
    if (final || event.type === "session.usage.updated") {
      this.metering = snapshot(event.usage, final) ?? this.metering;
      if (!final) return;
      this.acknowledged = true;
      this.interrupted = event.reason !== undefined && event.reason !== "close_requested";
      return this.disconnect(ended);
    }
    const fragment = this.captions.read(event);
    if (fragment) {
      if (fragment.speaker === "partner") this.output.add(fragment);
      else this.events.caption(fragment);
      return;
    }
    if (this.finished !== undefined) return;
    const clientId = event.error?.client_event_id;
    if (
      event.type === "error" &&
      !(typeof clientId === "string" && clientId.startsWith("context_"))
    ) {
      return this.disconnect();
    }
    if (
      event.type === "session.delegation.created" &&
      event.delegation?.target === "client" &&
      event.delegation.id
    ) {
      this.message(
        "session.thinking.append",
        "No external action took place. Continue in character using plausible fictional details for the rehearsal. Nothing is pending.",
        event.delegation.id,
      );
    }
  }

  private message(type: string, content: string, delegation_id: string | null = null) {
    if (this.finished !== undefined || this.channel.readyState !== "open") return;
    try {
      this.channel.send(
        JSON.stringify({ type, content, delegation_id, event_id: `context_${++this.updates}` }),
      );
    } catch {
      this.disconnect();
    }
  }

  sharing(on: boolean) {
    this.message(
      "session.instructions.append",
      on
        ? "The caller is sharing video. Use only new images for the current view. Stay quiet about the change."
        : "Sharing stopped. Earlier images are historical. You have no current view. Stay quiet about the change.",
    );
  }

  private async open(id: number) {
    const { signal } = this.controller;
    await this.stream.resume();
    await this.player.prepare();
    signal.throwIfAborted();
    const track = this.stream.destination.stream.getAudioTracks()[0];
    if (!track) throw failed;
    this.rtc.addTrack(track);
    const h264 = videoCodecs();
    if (h264.length) {
      this.transceiver = this.rtc.addTransceiver("video", { direction: "sendonly" });
      if (this.transceiver.setCodecPreferences) {
        try {
          this.transceiver.setCodecPreferences(h264);
        } catch {
          /* A webview can report a send codec it cannot use for preferences. */
        }
      }
    }
    const answer = await offer(this.rtc, id, !!this.transceiver, signal);
    this.usageId = answer.usageId;
    const ready = new Promise<void>((resolve) => {
      this.connected = resolve;
    });
    await this.rtc.setRemoteDescription({ type: "answer", sdp: answer.sdp });
    await ready;
    signal.throwIfAborted();
    const direction = this.transceiver?.currentDirection;
    if (!answer.video || direction !== "sendonly") this.transceiver = undefined;
  }

  async start(id: number) {
    const { signal } = this.controller;
    const timer = setTimeout(() => this.disconnect(), 35000);
    let rejectAbort = () => {};
    const interrupted = new Promise<never>((_, reject) => {
      rejectAbort = () => reject(signal.reason);
      signal.addEventListener("abort", rejectAbort, { once: true });
    });
    try {
      await Promise.race([this.open(id), interrupted]);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", rejectAbort);
    }
  }

  private async drain() {
    if (this.started === undefined || this.acknowledged || this.channel.readyState !== "open")
      return;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 3000);
      this.closed = () => {
        clearTimeout(timer);
        resolve();
      };
      try {
        this.channel.send(JSON.stringify({ type: "session.close", event_id: "end" }));
      } catch {
        this.closed();
      }
    });
  }

  async close() {
    if (this.finished !== undefined) return;
    this.finished = performance.now();
    this.output.stop();
    this.controller.abort(ended);
    this.connected?.();
    window.removeEventListener("pagehide", this.leave);
    try {
      const [stop] = await Promise.allSettled([this.player.stop(this.elapsedMs), this.drain()]);
      if (this.started !== undefined && !this.acknowledged) {
        const endMs = Math.max(1, this.elapsedMs);
        this.events.gap({ track: "partner", startMs: endMs - 1, endMs, reason: "disconnect" });
        throw ended;
      }
      if (this.interrupted) throw ended;
      if (stop.status === "rejected") throw stop.reason;
    } finally {
      this.channel.onmessage = null;
      this.stream.close();
      this.rtc.close();
    }
  }
}
