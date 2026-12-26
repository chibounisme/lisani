import type { Caption } from "./session";

export type LiveMessage = {
  type: string;
  session?: { model?: string; speech_eagerness?: string; audio?: { output?: { voice?: string } } };
  delta?: unknown;
  event_id?: unknown;
  usage?: unknown;
  reason?: unknown;
  start_ms?: unknown;
  end_ms?: unknown;
  delegation?: { id?: string; target?: string };
  error?: { client_event_id?: string };
};

export class Captions {
  private seen = new Set<string>();

  read(event: LiveMessage): Caption | undefined {
    const speaker =
      event.type === "session.input_transcript.delta"
        ? "you"
        : event.type === "session.output_transcript.delta"
          ? "partner"
          : undefined;
    const { delta: text, start_ms: startMs, end_ms: endMs, event_id: id } = event;
    if (
      !speaker ||
      typeof text !== "string" ||
      !text ||
      typeof startMs !== "number" ||
      typeof endMs !== "number" ||
      !Number.isSafeInteger(startMs) ||
      !Number.isSafeInteger(endMs) ||
      startMs < 0 ||
      endMs > 0xffff_ffff ||
      endMs <= startMs
    )
      return;

    if (typeof id !== "string" || !id) return { speaker, text, startMs, endMs };
    const key = `${speaker}:${id}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    return { speaker, text, startMs, endMs, eventId: id };
  }
}

// A data-channel caption can precede its audio. Hold future partner words until
// their interval begins, keeping delivery order when approximate times regress.
export class PartnerCaptions {
  private pending: Caption[] = [];
  private timer?: ReturnType<typeof setTimeout>;
  private stoppedAt?: number;
  private elapsed: () => number;
  private publish: (caption: Caption) => void;

  constructor(elapsed: () => number, publish: (caption: Caption) => void) {
    this.elapsed = elapsed;
    this.publish = publish;
  }

  add(caption: Caption) {
    this.pending.push(caption);
    if (this.timer === undefined) this.flush();
  }

  stop() {
    this.stoppedAt = this.elapsed();
    clearTimeout(this.timer);
    this.flush();
  }

  private flush() {
    this.timer = undefined;
    const at = this.stoppedAt ?? this.elapsed();
    while (this.pending[0]) {
      const next = this.pending[0];
      if (this.stoppedAt === undefined && next.startMs >= at) {
        const delay = Math.min(0x7fff_ffff, next.startMs - at + 1);
        this.timer = setTimeout(() => this.flush(), delay);
        return;
      }
      this.pending.shift();
      if (next.startMs < at) this.publish(next);
    }
  }
}
