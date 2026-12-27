import type { Span } from "../../desktop";
import { overlapMoments } from "../../insights/speech/overlaps";
import { possibleOverlap } from "../../insights/speech/uncaptioned";
import {
  type Call,
  type Finding,
  findingId,
  type Moment,
  type ReviewFocus,
  type Turn,
} from "../../records/call";
import { intersects } from "../../records/intervals";
import { turnAudio } from "../playback/turn";

export type Note = Moment & { finding?: Finding };
export type Selection = {
  span: Span;
  turn?: Turn;
  note?: Note;
  outcome?: "goal" | "clarity" | "relevance";
  measurements?: boolean;
};

function sameEvent(a: Note, b: Note) {
  return a.turnId === b.turnId && a.kind === b.kind && intersects(a, b);
}

export function notesFor(call: Call): Note[] {
  const reviewed = (call.review?.findings ?? []).map((f) => ({
    id: findingId(f),
    startMs: f.startMs,
    endMs: f.endMs,
    kind: f.kind,
    turnId: f.turnId,
    finding: f,
  }));
  // A review can arrive after the speaker has already kept or dismissed a local marker.
  const moments = [...call.moments.filter((m) => m.kind !== "overlap"), ...overlapMoments(call)];
  const decided = moments.filter((m) => {
    const d = call.decisions[m.id];
    return d?.state || d?.difficulty;
  });
  const findings = reviewed.filter((f) => !decided.some((m) => sameEvent(m, f)));
  const local = moments.filter((m) => !findings.some((f) => sameEvent(m, f)));
  return [...findings, ...local].sort((a, b) => a.startMs - b.startMs);
}
export function locate(call: Call, span: Span, note?: Note): Selection {
  const point = note?.kind === "manual" ? { startMs: span.startMs, endMs: span.startMs + 1 } : span;
  const near = call.turns.filter((t) => intersects(t, point));
  const turn =
    (note?.turnId ? call.turns.find((t) => t.id === note.turnId) : undefined) ??
    near.find((t) => t.speaker === "you") ??
    near[0];
  return { turn, span, note };
}
export function momentAt(call: Call, at: number, focus?: ReviewFocus): Selection {
  if (focus === "pace") {
    const turn = call.turns.find((t) => t.speaker === "you" && t.startMs === at);
    if (turn) return { turn, span: turn, measurements: true };
  }
  if (focus === "goal" || focus === "clarity") {
    const outcome = call.review?.[focus];
    const turn = call.turns.find((t) => t.id === outcome?.turnId && t.startMs === at);
    if (turn) return { span: turn, turn, outcome: focus };
  }
  const note = notesFor(call).find((n) => {
    const choice = call.decisions[n.id];
    if (n.startMs !== at || choice?.state === "dismiss") return false;
    if (focus === "kept") return choice?.state === "keep";
    if (focus === "difficult") return choice?.difficulty === "yes" && n.kind !== "success";
    if (focus === "delivery") return n.kind === "pause";
    return !focus;
  });
  const selected = locate(call, note ?? { startMs: at, endMs: at + 1 }, note);
  return {
    ...selected,
    span: note ?? selected.turn ?? { startMs: at, endMs: Math.min(call.durationMs, at + 1800) },
  };
}

export function highlights(call: Call, notes: Note[]) {
  const kept = notes.filter((n) => call.decisions[n.id]?.state !== "dismiss");
  const strength =
    kept.find((n) => n.kind === "success" && n.finding?.evidenceId) ??
    kept.find((n) => n.kind === "success");
  const practice =
    kept.find((n) => n.kind !== "success" && call.decisions[n.id]?.difficulty === "yes") ??
    kept.find(
      (n) =>
        n.kind === "clarity" &&
        !!n.finding?.evidenceId &&
        n.finding.strategy &&
        n.finding.strategy !== "none",
    ) ??
    kept.find((n) => n.kind === "wording");
  const listen =
    kept.find(
      (n) =>
        n !== practice &&
        ["start", "stretch", "repeat", "restart", "movement", "quiet"].includes(n.kind),
    ) ?? kept.find((n) => n !== practice && !["success", "pause", "overlap"].includes(n.kind));
  return { strength, practice, listen };
}

export function byTurn(call: Call, notes: Note[]) {
  const map = new Map<string, Note[]>();
  const ids = new Set(call.turns.map((t) => t.id));
  for (const n of notes) {
    const id = n.turnId && ids.has(n.turnId) ? n.turnId : (locate(call, n, n).turn?.id ?? "");
    const list = map.get(id) ?? [];
    list.push(n);
    map.set(id, list);
  }
  return map;
}

export function exchange(call: Call, selection: Selection): Span {
  const { span, turn } = selection;
  if (!turn) return span;
  const lines = call.turns.filter((t) => t.id === turn.id || !possibleOverlap(call, t));
  const i = lines.findIndex((t) => t.id === turn.id);
  const result = turnAudio(call, turn);
  result.startMs = Math.min(result.startMs, span.startMs);
  result.endMs = Math.max(result.endMs, span.endMs);
  for (const other of [lines[i - 1], lines[i + 1]]) {
    if (!other || other.speaker === turn.speaker) continue;
    const audio = turnAudio(call, other);
    result.startMs = Math.min(result.startMs, audio.startMs);
    result.endMs = Math.max(result.endMs, audio.endMs);
  }
  return result;
}

// Offer the speaker's own clarification only when the next exchange supports it.
export function followUp(call: Call, note: Note | undefined, notes: Note[]) {
  const f = note?.finding;
  if (
    !note ||
    !f ||
    f.kind !== "clarity" ||
    f.strategy !== "detail" ||
    !f.evidenceId ||
    call.decisions[note.id]?.state === "dismiss"
  )
    return;
  const index = call.turns.findIndex((t) => t.id === f.evidenceId);
  if (index < 0 || call.turns[index - 1]?.id !== f.turnId) return;
  const question = call.turns[index],
    answer = call.turns[index + 1],
    reply = call.turns[index + 2];
  if (
    question?.speaker !== "partner" ||
    answer?.speaker !== "you" ||
    !reply?.text ||
    reply.speaker !== "partner" ||
    answer.startMs < question.endMs ||
    reply.startMs < answer.endMs
  )
    return;
  const supported = notes.find(
    (n) =>
      n.kind === "success" &&
      n.turnId === answer.id &&
      n.finding?.evidenceId === reply.id &&
      call.decisions[n.id]?.state !== "dismiss",
  );
  const quote = supported?.finding?.quote;
  if (supported && quote && Array.from(quote).length <= 90 && answer.text.includes(quote)) {
    return { quote, selection: { turn: answer, note: supported, span: supported } };
  }
}
