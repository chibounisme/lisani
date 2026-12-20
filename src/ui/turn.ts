import type { Take } from "../desktop";

export const modes = ["natural", "manual", "hold"] as const;
export type TurnTaking = {
  mode: (typeof modes)[number];
};
export type Turn = TurnTaking & { camera: boolean };
export const turnLimit = 120_000;

export function unusableTurn(take: Pick<Take, "durationMs" | "interrupted">) {
  if (take.interrupted || !(take.durationMs > 0)) return "interrupted";
  if (take.durationMs > turnLimit) return "limit";
}

export type End = "finish" | "release" | "blur" | "cancel" | "limit" | "interrupt";
export type Phase = "opening" | "recording" | "stopping" | "discarding";

export class Capture {
  phase: Phase = "opening";
  private held: boolean;
  changing = false;

  constructor(held: boolean) {
    this.held = held;
  }

  chooseMicrophone() {
    this.held = false;
  }

  opened() {
    if (this.phase !== "opening") return false;
    this.phase = "recording";
    return true;
  }

  stop(reason: End) {
    if (reason === "release" && !this.held) return;
    if (reason === "blur" && !this.held) return;
    const finish = reason === "finish" || reason === "release";
    if (this.phase === "opening" && reason !== "finish") {
      this.phase = "discarding";
      return this.phase;
    }
    if (this.phase === "stopping" && !finish) {
      this.phase = "discarding";
      return;
    }
    if (this.phase !== "recording") return;
    this.phase = finish ? "stopping" : "discarding";
    return this.phase;
  }
}
