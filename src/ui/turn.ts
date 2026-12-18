import type { Meter, Take } from "../desktop";

export const modes = ["manual", "natural", "hold"] as const;
export const waits = [3, 6, 10] as const;
export type TurnTaking = {
  mode: (typeof modes)[number];
  patience: (typeof waits)[number];
};
export type Turn = TurnTaking & { reviewWords: boolean };
export const turnLimit = 120_000;
export const limitMessage = "Two-minute limit reached. Nothing was sent. Try a shorter turn.";
export const interruptedMessage = "Recording interrupted. Nothing was sent. Check your microphone.";

export function unusableTurn(take: Pick<Take, "durationMs" | "interrupted">) {
  if (take.interrupted || !(take.durationMs > 0)) return interruptedMessage;
  if (take.durationMs > turnLimit) return limitMessage;
}

const maxGapMs = 500;

export class Pause {
  private manual = false;
  private spoke = false;
  private quietSince?: number;
  private previous?: { recordingId: number; analyzedMs: number; now: number };

  keepTalking() {
    this.manual = true;
    return "manual" as const;
  }

  remaining(
    frame: Pick<Meter, "speech" | "recordingId" | "clipping" | "interrupted" | "analyzedMs">,
    now: number,
    patience: Turn["patience"],
  ) {
    if (this.manual) return "manual";
    const { recordingId, analyzedMs } = frame;
    if (analyzedMs === null || !Number.isSafeInteger(analyzedMs) || analyzedMs < 0)
      return this.keepTalking();
    const last = this.previous?.recordingId === recordingId ? this.previous : undefined;
    if (last && analyzedMs < last.analyzedMs) return this.keepTalking();
    // A responsive meter can repeat the last frame while the microphone stalls.
    if (last && analyzedMs === last.analyzedMs && now - last.now > maxGapMs)
      return this.keepTalking();
    if (!last || now - last.now > maxGapMs || analyzedMs - last.analyzedMs > maxGapMs) {
      this.spoke = false;
      this.quietSince = undefined;
    }
    if (analyzedMs !== last?.analyzedMs) this.previous = { recordingId, analyzedMs, now };
    if (frame.interrupted || frame.clipping || frame.speech) {
      this.spoke = !frame.interrupted && !frame.clipping && frame.speech;
      this.quietSince = undefined;
      return;
    }
    if (!this.spoke) return;
    this.quietSince ??= analyzedMs;
    return Math.max(0, patience - Math.floor((analyzedMs - this.quietSince) / 1000));
  }
}

export type End = "finish" | "pause" | "release" | "blur" | "cancel" | "limit" | "interrupt";
export type Phase = "opening" | "recording" | "stopping" | "discarding";

export class Capture {
  phase: Phase = "opening";
  private held: boolean;
  changing = false;
  readonly pause = new Pause();
  private automatic = false;

  constructor(held: boolean) {
    this.held = held;
  }

  chooseMicrophone() {
    this.held = false;
    this.pause.keepTalking();
  }

  opened() {
    if (this.phase !== "opening") return false;
    this.phase = "recording";
    return true;
  }

  stop(reason: End) {
    if (reason === "release" && !this.held) return;
    if (reason === "blur" && !this.held && !this.automatic) {
      this.pause.keepTalking();
      return;
    }
    const finish = reason === "finish" || reason === "release" || reason === "pause";
    if (this.phase === "opening" && reason !== "finish") {
      this.phase = "discarding";
      return this.phase;
    }
    if (this.phase === "stopping" && !finish) {
      this.phase = "discarding";
      return;
    }
    if (this.phase !== "recording") return;
    this.automatic = reason === "pause";
    this.phase = finish ? "stopping" : "discarding";
    return this.phase;
  }
}
