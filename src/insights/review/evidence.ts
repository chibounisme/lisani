import type { Call, Finding, Reviewer, ReviewResult, Turn, Verdict } from "../../records/call";
import { findingId, luna } from "../../records/call";
import { findingKinds } from "../../records/decode/checks";
import { fragments } from "../../records/fragments";
import { covers, intersects } from "../../records/intervals";
import { conservativeEdit, exactQuote, omitsNegation } from "./quotes";

type Evidence = Pick<ReviewResult, "findings" | "videoFrames" | "audioRanges">;
export function sound(kind: Finding["kind"]) {
  return !["success", "wording", "clarity"].includes(kind);
}

function signal(f: Finding, call: Call, frames: number[], result: Evidence) {
  if (!covers(call.ranges.you, f) || !covers(result.audioRanges ?? [], f)) return false;
  if (call.gaps.some((g) => g.track === "you" && intersects(g, f))) return false;
  if (
    call.measures.some(
      (m) => ["mute", "clipping", "overlap", "gap"].includes(m.kind) && intersects(m, f),
    )
  )
    return false;
  const pauses = [...call.moments, ...call.measures].filter(
    (m) => m.kind === "pause" && intersects(m, f),
  );
  const speech = call.measures
    .filter((m) => m.kind === "speech" && intersects(m, f))
    .map((m) => ({ startMs: Math.max(m.startMs, f.startMs), endMs: Math.min(m.endMs, f.endMs) }))
    .filter((m) => !pauses.some((p) => p.startMs <= m.startMs && p.endMs >= m.endMs));
  if (!speech.length) return false;
  if (f.kind !== "movement") return true;
  if (
    !["jaw", "lip_contact", "lip_opening"].includes(f.movement ?? "") ||
    !call.reviewVideo ||
    !call.video ||
    !covers(call.ranges.camera, f)
  )
    return false;
  if (call.gaps.some((g) => g.track === "camera" && intersects(g, f))) return false;
  const times = frames.filter((t) => t >= f.startMs && t < f.endMs);
  return times.some((end, i) => {
    const start = times[i - 2];
    return (
      start !== undefined &&
      end - start <= 500 &&
      !pauses.some((p) => p.startMs <= end && p.endMs > start) &&
      speech.some((s) => s.startMs <= start && s.endMs > end)
    );
  });
}
function linked(f: Finding, turn: Turn, call: Call) {
  if (!f.evidenceId) return f.kind !== "clarity";
  const next = call.turns[call.turns.indexOf(turn) + 1];
  return (
    next?.id === f.evidenceId &&
    next.speaker === "partner" &&
    !!next.text.trim() &&
    next.startMs >= turn.endMs
  );
}

function backed(
  f: Finding,
  turn: Turn,
  call: Call,
  frames: number[],
  model: Reviewer,
  result: Evidence,
) {
  if (
    !findingKinds.includes(f.kind) ||
    turn.speaker !== "you" ||
    f.startMs < turn.startMs ||
    f.endMs > turn.endMs ||
    f.endMs <= f.startMs ||
    f.endMs > call.durationMs ||
    !Number.isSafeInteger(f.startMs) ||
    !Number.isSafeInteger(f.endMs)
  )
    return false;
  if (turn.text ? !exactQuote(turn.text, f.quote) : !!f.quote || !sound(f.kind)) return false;
  if (!linked(f, turn, call)) return false;
  if (!sound(f.kind)) return !!f.explanation.trim() && !omitsNegation(turn.text, f.quote);
  return !f.evidenceId && model !== luna && signal(f, call, frames, result);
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
  preserveTiming = false,
) {
  const findings: Finding[] = [];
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
  for (const proposed of result.findings) {
    if (proposed.startMs < start || proposed.endMs > end) continue;
    const turn = call.turns.find((t) => t.id === proposed.turnId);
    if (!turn || !backed(proposed, turn, call, frames, model, result)) continue;
    const aligned = align(proposed, turn, start, end);
    if (!aligned) continue;
    const f = preserveTiming ? proposed : aligned;
    const suggestion = f.kind === "wording" ? conservativeEdit(f.quote, f.suggestion) : "";
    if (f.kind === "wording" && !suggestion) continue;
    findings.push({ ...f, suggestion, explanation: sound(f.kind) ? "" : f.explanation });
  }
  return { findings: distinctFindings(findings), frames };
}

export function verdict(call: Call, proposed: Verdict) {
  if (proposed.rating === "insufficient" || !proposed.reason.trim()) return;
  const cited = call.turns.find((t) => t.id === proposed.turnId && t.speaker === "you" && t.text);
  if (cited && ["yes", "partly", "no"].includes(proposed.rating)) return proposed;
}
