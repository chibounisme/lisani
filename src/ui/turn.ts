import type { Take } from "../desktop";

export const turnLimit = 120_000;

export function unusableTurn(take: Pick<Take, "durationMs" | "interrupted">) {
  if (take.interrupted || !(take.durationMs > 0)) return "interrupted";
  if (take.durationMs > turnLimit) return "limit";
}
