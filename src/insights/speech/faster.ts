import type { Span } from "../../desktop";
import type { Caption } from "../../live/session";
import type { Call, Range, Turn } from "../../records/call";
import { addRange, intersects, missingRanges, total } from "../../records/intervals";
import { wordsPerMinute } from "./pace";
import { audible } from "./signal";
import { wordMatches } from "./words";

type Sample = Span & { words: number; letters: number };
function measured(call: Call, span: Span) {
  const speech: Range[] = [];
  for (const m of call.measures) {
    if (!intersects(m, span)) continue;
    if (m.kind !== "speech") return false;
    addRange(speech, m.startMs, m.endMs, 0);
  }
  const gaps = missingRanges(span.startMs, span.endMs, speech);
  return total(gaps) <= (span.endMs - span.startMs) * 0.25 && gaps.every(([a, b]) => b - a < 400);
}

// Compare adjacent stretches of one reply. Both recent samples must be faster
// than both earlier samples by word and letter rate, with speech behind them.
export function faster(call: Call, turn: Turn, through: number): Span | undefined {
  const parts = turn.fragments;
  if (!parts || through < 20 || turn.original !== undefined || turn.speaker !== "you") return;
  const last = parts[through - 1];
  if (!last || last.endMs - turn.startMs < 20_000) return;
  const samples: Sample[] = [];
  const script = /\p{Script=Arabic}/u.test(last.text) ? "Arabic" : "Latin";
  let startIndex = 0;
  let endMs = last.endMs,
    count = 0;
  for (let i = through - 1; i >= 0; i--) {
    const p = parts[i],
      next = parts[i + 1];
    if (
      !p ||
      p.startMs < turn.startMs ||
      p.endMs > turn.endMs ||
      p.endMs <= p.startMs ||
      p.endMs - p.startMs > 1500
    )
      return;
    if (i < through - 1 && next && (p.endMs > next.startMs || next.startMs - p.endMs >= 400))
      return;
    count++;
    const duration = endMs - p.startMs;
    if (duration < 5000) continue;
    const prior = parts[i - 1];
    if (prior && /\p{L}$/u.test(prior.text) && /^\p{L}/u.test(p.text)) continue;
    if (duration > 6800 || count < 5) return;
    const text = parts
      .slice(i, i + count)
      .map((piece) => piece.text)
      .join("");
    const words = wordsPerMinute(text, duration, script);
    if (!words || /\p{N}/u.test(text)) return;
    const letters = (text.match(/\p{L}/gu)?.length ?? 0) / duration;
    samples.push({ startMs: p.startMs, endMs, words, letters });
    if (samples.length === 4) {
      startIndex = i;
      break;
    }
    count = 0;
    endMs = prior?.endMs ?? p.startMs;
  }
  const [now, recent, before, first] = samples;
  if (!now || !recent || !before || !first) return;
  if (
    Math.min(now.words, recent.words) < 1.4 * Math.max(before.words, first.words) ||
    Math.min(now.letters, recent.letters) < 1.25 * Math.max(before.letters, first.letters)
  )
    return;
  const comparison = { startMs: first.startMs, endMs: now.endMs };
  if (!audible(call, comparison)) return;
  for (const m of call.measured) {
    if (!intersects(comparison, m)) continue;
    if (
      m.delivery.gaps.some(
        (g) => m.startMs + g.startMs < now.endMs && m.startMs + g.endMs > first.startMs,
      )
    )
      return;
  }
  if (!samples.every((s) => measured(call, s))) return;
  const text = parts
    .slice(startIndex, through)
    .map((p) => p.text)
    .join("");
  if (wordMatches({ ...turn, text, fragments: undefined }).length) return;
  return { startMs: recent.startMs, endMs: now.endMs };
}

export function paceMoments(call: Call, turn: Turn) {
  const spans: Span[] = [];
  if (turn.endMs - turn.startMs < 20_000 || turn.original !== undefined) return spans;
  const parts = turn.fragments;
  if (
    !parts ||
    parts
      .map((p) => p.text)
      .join("")
      .trim() !== turn.text
  )
    return spans;
  let next = turn.startMs + 20_000;
  for (let i = 19; i < parts.length; i++) {
    const part = parts[i];
    if (!part || part.endMs < next) continue;
    const span = faster(call, turn, i + 1);
    if (span) spans.push(span);
    next = part.endMs + (span ? 30_000 : 600);
  }
  return spans;
}

export class LivePace {
  private unreliable = 0;
  private checked = 0;

  received(part: Caption, atMs?: number) {
    if (part.speaker !== "you") return;
    if (atMs === undefined || atMs < part.endMs - 100 || atMs - part.endMs > 600)
      this.unreliable = Math.max(this.unreliable, part.endMs);
  }

  quicker(call: Call, atMs: number) {
    const turn = call.turns.at(-1);
    if (turn?.speaker !== "you" || !turn.fragments) return false;
    const end = turn.endMs;
    if ((call.ranges.you.at(-1)?.[1] ?? 0) < end) return false;
    if (end - turn.startMs < 20_000 || end < this.checked + 600 || end > atMs || atMs - end > 600)
      return false;
    this.checked = end;
    const result = faster(call, turn, turn.fragments.length);
    return !!result && (this.unreliable <= turn.startMs || end - this.unreliable >= 27_200);
  }
}
