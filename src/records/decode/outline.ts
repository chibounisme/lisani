import type { Outline } from "../call";
import { created, knownReviewer, momentKinds, readable, type Stored, text, time } from "./checks";

const emptyScene = { situation: "", listener: "" };
function at(value?: number) {
  return value !== undefined && time(value) ? value : undefined;
}
function rating(value: Outline["goal"]) {
  return value === "yes" || value === "no" || value === "partly" || value === "insufficient"
    ? value
    : undefined;
}
const title = (s?: string) => (text(s) ? s : undefined);
const duration = (n?: number) => at(n) ?? 0;

// Only fields used by History and Stats leave this boundary, even for a malformed summary.
export function readSummary(item: Stored<Outline>): Outline {
  const { id, parentId, result, excerpts, delivery } = item;
  function example(mark: Outline["kept"]) {
    if (mark && momentKinds.includes(mark.kind) && time(mark.atMs) && mark.atMs < durationMs)
      return { kind: mark.kind, atMs: mark.atMs, quote: title(mark.quote) };
  }
  const durationMs = Math.max(duration(item.durationMs), duration(item.recoveredDurationMs));
  const base: Outline = {
    id,
    parentId: title(parentId),
    createdMs: created(item.createdMs) ? item.createdMs : 0,
    durationMs,
    status: "partial",
    scene: emptyScene,
    language: "Unknown",
    video: false,
    speechMs: 0,
  };
  if (!readable(item)) return base;
  const { situation, listener } = item.scene;
  return {
    ...base,
    status: item.status === "complete" && durationMs === item.durationMs ? "complete" : "partial",
    scene: { situation, listener },
    language: item.language,
    video: item.video === true,
    title: title(item.title),
    speechMs: duration(item.speechMs),
    parentAt: at(item.parentAt),
    firstLine: title(item.firstLine),
    excerpts: excerpts && {
      goal: title(excerpts.goal),
      clarity: title(excerpts.clarity),
      delivery: title(excerpts.delivery),
      pace: title(excerpts.pace),
    },
    kept: example(item.kept),
    difficult: example(item.difficult),
    result:
      result && knownReviewer(result.model) && result.version === 1
        ? {
            model: result.model,
            version: 1,
            state: ["complete", "failed", "cancelled", "stale"].includes(result.state)
              ? result.state
              : "partial",
          }
        : undefined,
    goal: rating(item.goal),
    clarity: rating(item.clarity),
    goalAt: at(item.goalAt),
    clarityAt: at(item.clarityAt),
    ease:
      item.ease === "easy" || item.ease === "mixed" || item.ease === "hard" ? item.ease : undefined,
    delivery:
      delivery &&
      time(delivery.speechMs) &&
      time(delivery.spanMs) &&
      time(delivery.pauses) &&
      time(delivery.atMs)
        ? {
            speechMs: delivery.speechMs,
            spanMs: delivery.spanMs,
            pauses: delivery.pauses,
            atMs: delivery.atMs,
            pace:
              delivery.pace &&
              time(delivery.pace.atMs) &&
              time(delivery.pace.words) &&
              time(delivery.pace.spanMs)
                ? {
                    words: delivery.pace.words,
                    atMs: delivery.pace.atMs,
                    spanMs: delivery.pace.spanMs,
                  }
                : undefined,
          }
        : undefined,
  };
}
