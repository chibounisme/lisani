import type { Call, Finding, Reviewer, ReviewResult, Turn } from "../../records/call";
import { findingId, knownReviewVersion, legacyReviewVersion, luna } from "../../records/call";
import { findingKinds } from "../../records/decode/checks";
import { fragments } from "../../records/fragments";
import { withValidatedSamples } from "../speech/measurements";
import { textFinding } from "./exchange";
import { clean, conservativeEdit, exactQuote } from "./quotes";
import { signal } from "./signal";

export { verdict } from "./exchange";

type Evidence = Pick<ReviewResult, "findings" | "videoFrames" | "audioRanges">;
export function sound(kind: Finding["kind"]) {
  return !["success", "wording", "clarity"].includes(kind);
}

function backed(
  f: Finding,
  turn: Turn,
  call: Call,
  frames: number[],
  model: Reviewer,
  result: Evidence,
  legacy: boolean,
): Finding | undefined {
  if (
    !findingKinds.includes(f.kind) ||
    turn.speaker !== "you" ||
    f.startMs < turn.startMs ||
    f.endMs > turn.endMs ||
    f.endMs <= f.startMs ||
    f.endMs > call.durationMs ||
    !Number.isSafeInteger(f.startMs) ||
    !Number.isSafeInteger(f.endMs) ||
    !clean(f.quote, 240) ||
    !clean(f.explanation) ||
    !clean(f.suggestion) ||
    (f.kind !== "movement" && f.movement && f.movement !== "none") ||
    (f.kind !== "clarity" && f.strategy && f.strategy !== "none")
  )
    return;
  if (turn.text.trim() ? !exactQuote(turn.text, f.quote) : !!f.quote || !sound(f.kind)) return;
  if (!sound(f.kind)) return textFinding(call, turn, f, legacy);
  if (!f.evidenceId && !f.evidenceQuote && model !== luna && signal(f, call, frames, result))
    return { ...f, explanation: "" };
}

function align(f: Finding, turn: Turn, start: number, end: number) {
  if (!f.quote) return f;
  const index = turn.text.indexOf(f.quote);
  const span = fragments(turn)?.(index, index + f.quote.length);
  if (!span) return f;
  if (sound(f.kind)) {
    const distance = Math.max(f.startMs - span.endMs, span.startMs - f.endMs);
    return distance <= 550 ? f : undefined;
  }
  if (span.endMs <= start || span.startMs >= end) return;
  return span.startMs >= start && span.endMs <= end ? { ...f, ...span } : f;
}

// Every window has the full transcript. Keep the first marker for an exact
// citation so later windows and retries cannot detach a speaker's decision.
export function distinctFindings(findings: Finding[]) {
  const ids = new Set<string>();
  const citations = new Set<string>();
  return findings.filter((f) => {
    const id = findingId(f);
    if (ids.has(id)) return false;
    if (!sound(f.kind)) {
      const citation = JSON.stringify([f.turnId, f.kind, f.quote, f.evidenceId]);
      if (citations.has(citation)) return false;
      citations.add(citation);
    }
    ids.add(id);
    return true;
  });
}

export function supported(
  call: Call,
  result: Evidence,
  model: Reviewer,
  start: number,
  end: number,
  archivedVersion?: number,
) {
  const findings: Finding[] = [];
  if (archivedVersion !== undefined && !knownReviewVersion(archivedVersion))
    return { findings, frames: [] };
  const legacy = archivedVersion === legacyReviewVersion;
  const frames =
    model !== luna && call.reviewVideo && call.video && call.review?.video !== false
      ? [
          ...new Set(
            result.videoFrames.filter(
              (t) =>
                Number.isInteger(t) &&
                t >= start &&
                t < end &&
                !call.gaps.some((g) => g.track === "camera" && g.startMs <= t && t < g.endMs) &&
                call.ranges.camera.some(([a, b]) => t >= a && t < b),
            ),
          ),
        ].sort((a, b) => a - b)
      : [];
  const source =
    model !== luna && result.findings.some((f) => sound(f.kind))
      ? withValidatedSamples(call)
      : call;
  for (const proposed of result.findings) {
    if (proposed.startMs < start || proposed.endMs > end) continue;
    const turn = call.turns.find((t) => t.id === proposed.turnId);
    if (!turn) continue;
    const checked = backed(proposed, turn, source, frames, model, result, legacy);
    if (!checked) continue;
    const aligned = align(checked, turn, start, end);
    if (!aligned) continue;
    const f = archivedVersion === undefined ? aligned : checked;
    const suggestion = f.kind === "wording" ? conservativeEdit(f.quote, f.suggestion) : "";
    if (f.kind === "wording" && !suggestion) continue;
    findings.push({ ...f, suggestion });
  }
  return { findings: distinctFindings(findings), frames };
}
