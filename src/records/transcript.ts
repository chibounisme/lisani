import type { Caption } from "../live/session";
import type { Turn } from "./call";

type Fragment = Caption & { index: number };
type Line = {
  speaker: Caption["speaker"];
  startMs: number;
  endMs: number;
  parts: Fragment[];
  snapshot?: Turn;
};

function order(a: Fragment, b: Fragment) {
  return a.startMs - b.startMs || a.index - b.index;
}

const punctuation = /^[.,!?…،؟。，！？]+$/u;

function continues(line: Line, previous: Line, startMs: number) {
  const gap = startMs - line.endMs;
  if (line === previous && gap < 4000) return true;
  const tail = line.parts.findLast((p) => p.text.trim())?.text.trimEnd() ?? "";
  const finished = /(?:[!?؟。！]|(?<!\.)\.)["'”»)]*$/u.test(tail);
  if (line === previous) return !finished;
  if (previous.startMs >= line.endMs || gap >= 1000) return false;
  if (startMs < previous.endMs) return true;
  if (line.startMs >= previous.startMs && line.endMs <= previous.endMs) return false;
  return previous.endMs - previous.startMs < 1000 && !finished;
}

// Deltas may contain a space before a stop instead of after it. Edit only
// separator characters so the next word stays on its own fragment's clock.
function joinWords(parts: { text: string }[]) {
  const raw = parts.map((p) => p.text).join("");
  const separators = /(?<=[\p{L}\p{M}]) +[.,،。，](?=\s|\p{L}|$)/gu;
  const edits = new Map<number, string>();
  for (const match of raw.matchAll(separators)) {
    const at = match.index + match[0].length - 1;
    for (let i = match.index; i < at; i++) edits.set(i, "");
    if (/^\p{L}/u.test(raw.slice(at + 1))) edits.set(at, `${raw.charAt(at)} `);
  }
  if (!edits.size) return raw;
  let start = 0;
  for (const part of parts) {
    const end = start + part.text.length;
    let text = "";
    while (start < end) {
      text += edits.get(start) ?? raw.charAt(start);
      start++;
    }
    part.text = text;
  }
  return parts.map((p) => p.text).join("");
}

function publish(line: Line): Turn {
  if (line.snapshot) return line.snapshot;
  // Live timestamps locate a line. Words within it follow delivery order.
  const parts = [...line.parts].sort((a, b) => a.index - b.index);
  const fragments = parts.map(({ startMs, endMs, text }) => ({ startMs, endMs, text }));
  const text = joinWords(fragments);
  line.snapshot = {
    id: `t${parts[0]?.index}`,
    speaker: line.speaker,
    startMs: line.startMs,
    endMs: line.endMs,
    text: text.trim(),
    fragments: fragments.filter((fragment) => fragment.text),
  };
  return line.snapshot;
}

export class Transcript {
  private parts: Fragment[] = [];
  private ids = new Set<string>();
  private lines: Line[] = [];
  private latest: Partial<Record<Caption["speaker"], Line>> = {};
  private previous?: Line;

  add(value: Caption) {
    const { startMs, endMs, speaker, text } = value;
    if (
      !text ||
      !Number.isSafeInteger(startMs) ||
      !Number.isSafeInteger(endMs) ||
      endMs <= startMs ||
      startMs < 0
    )
      return false;
    const id = value.eventId && `${speaker}:${value.eventId}`;
    if (id && this.ids.has(id)) return false;
    if (id) this.ids.add(id);
    const part = { ...value, index: this.parts.length + 1 };
    const last = this.parts.at(-1);
    this.parts.push(part);
    if (last && order(part, last) < 0) {
      this.parts.sort(order);
      this.lines = [];
      this.latest = {};
      this.previous = undefined;
      for (const item of this.parts) this.join(item);
    } else this.join(part);
    return true;
  }

  private join(part: Fragment) {
    const { speaker, startMs, endMs } = part;
    let line = this.latest[speaker];
    const space = !part.text.trim();
    const mark = space || punctuation.test(part.text.trim());
    const suffix = mark && line && startMs - line.endMs < 1000;
    if (line && suffix && (space || line !== this.previous)) {
      line.parts.push({ ...part, startMs: line.endMs - 1, endMs: line.endMs });
      line.snapshot = undefined;
      return;
    }
    if (space && !line) return;
    if (!line || !this.previous || (!suffix && !continues(line, this.previous, startMs))) {
      line = { speaker, startMs, endMs, parts: [] };
      this.lines.push(line);
      this.latest[speaker] = line;
    }
    line.parts.push(part);
    line.endMs = Math.max(line.endMs, endMs);
    line.snapshot = undefined;
    // A delayed full stop shouldn't interrupt the other speaker's reply.
    if (!mark || !this.previous) this.previous = line;
  }

  turns(): Turn[] {
    return this.lines.map(publish).filter((t) => t.text && !punctuation.test(t.text));
  }
}

export function captionLines(turns: Turn[]) {
  let you = "",
    partner = "";
  for (let i = turns.length - 1; i >= 0; i--) {
    const t = turns[i];
    if (!t) continue;
    if (t.speaker === "you" && !you) you = t.text;
    if (t.speaker === "partner" && !partner) partner = t.text;
    if (you && partner) break;
  }
  return { you, partner };
}
