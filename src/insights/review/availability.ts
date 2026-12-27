import { astra, type Call } from "../../records/call";
import { microphoneRanges, type SourceGap, sourceGap } from "./coverage";

export { sourceGap };

type Blocker = SourceGap | { reason: "unchecked"; turn?: never };

export function availability(call: Call): Blocker | undefined {
  const review = call.review;
  if (review?.state !== "partial") return sourceGap(call);
  const audio = review.model === astra ? microphoneRanges(call) : undefined;
  const gap = sourceGap(call, audio);
  if (gap) return gap;
  const missing = [...review.missing, ...(review.audioMissing ?? [])];
  if (!missing.length) return;
  if (audio && !missing.some(([x, y]) => audio.some(([a, b]) => a < y && b > x)))
    return { reason: "recordingGap" };
  return { reason: "unchecked" };
}
