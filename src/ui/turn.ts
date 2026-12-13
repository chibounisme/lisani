import type { Meter, Take } from "../desktop";

export type Turn = {
  mode: "manual" | "natural" | "hold";
  patience: 3 | 6 | 10;
  reviewWords?: boolean;
};
export const turnLimit = 120_000;
export const limitMessage = "Two-minute limit reached. Nothing was sent. Try a shorter turn.";
export const interruptedMessage = "Recording interrupted. Nothing was sent. Check your microphone.";

export function unusableTurn(take: Pick<Take, "durationMs" | "interrupted">) {
  if (take.interrupted || !(take.durationMs > 0)) return interruptedMessage;
  if (take.durationMs > turnLimit) return limitMessage;
}

export class Pause {
  private manual = false;
  private spoke = false;
  private quietSince?: number;
  private previous?: number;
  private recording?: number;

  keepTalking() {
    this.manual = true;
    return "manual" as const;
  }

  remaining(
    frame: Pick<Meter, "speech" | "recordingId" | "clipping" | "interrupted">,
    now: number,
    patience: Turn["patience"],
  ) {
    if (this.manual) return "manual";
    // A suspended meter can't establish silence across the gap.
    if (
      this.recording !== frame.recordingId ||
      (this.previous !== undefined && now - this.previous > 500)
    ) {
      this.spoke = false;
      this.quietSince = undefined;
    }
    this.recording = frame.recordingId;
    this.previous = now;
    if (frame.interrupted || frame.clipping || frame.speech) {
      this.spoke = !frame.interrupted && !frame.clipping && frame.speech;
      this.quietSince = undefined;
      return;
    }
    if (!this.spoke) return;
    this.quietSince ??= now;
    return Math.max(0, patience - Math.floor((now - this.quietSince) / 1000));
  }
}

export type End = "finish" | "pause" | "release" | "blur" | "cancel" | "limit" | "interrupt";
export type Phase = "opening" | "recording" | "stopping" | "discarding";

export class Capture {
  phase: Phase = "opening";
  readonly held: boolean;
  readonly pause = new Pause();
  private automatic = false;

  constructor(held: boolean) {
    this.held = held;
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
    if (
      (this.phase === "opening" && reason !== "finish") ||
      (this.phase === "stopping" && !finish)
    ) {
      this.phase = "discarding";
      return;
    }
    if (this.phase !== "recording") return;
    this.automatic = reason === "pause";
    this.phase = finish ? "stopping" : "discarding";
    return this.phase;
  }
}
