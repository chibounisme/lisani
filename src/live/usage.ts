import type { Metering } from "../usage/totals";

function seconds(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value * 1000 <= 0xffff_ffff
  );
}

// Each Live report replaces the previous cumulative duration. The final total
// includes any unused WebRTC minimum, and video overlaps the audio clock.
export function snapshot(value: unknown, reported: boolean): Metering | undefined {
  if (!value || typeof value !== "object") return;
  const {
    seconds: total,
    active_seconds: active,
    paused_seconds: paused,
    video_seconds: video = 0,
  } = value as Record<string, unknown>;
  if (!seconds(total) || !seconds(video) || video > total) return;
  if (active !== undefined && !seconds(active)) return;
  if (paused !== undefined && !seconds(paused)) return;
  const standby = paused ?? (active === undefined ? 0 : total - active);
  if (standby < 0 || standby > total || (active !== undefined && active + standby !== total))
    return;
  return {
    voiceMs: (total - standby) * 1000,
    standbyMs: standby * 1000,
    videoMs: video * 1000,
    reported,
  };
}
