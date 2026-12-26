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

function publish(line: Line): Turn {
  if (line.snapshot) return line.snapshot;
  // Live timestamps locate a line. Words within it follow delivery order.
  const parts = [...line.parts].sort((a, b) => a.index - b.index);
  line.snapshot = {
    id: `t${parts[0]?.index}`,
    speaker: line.speaker,
    startMs: line.startMs,
    endMs: line.endMs,
    text: parts
      .map((p) => p.text)
      .join("")
      .trim(),
    fragments: parts.map(({ startMs, endMs, text }) => ({ startMs, endMs, text })),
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
    if (!line || !this.previous || !continues(line, this.previous, startMs)) {
      line = { speaker, startMs, endMs, parts: [] };
      this.lines.push(line);
      this.latest[speaker] = line;
    }
    line.parts.push(part);
    line.endMs = Math.max(line.endMs, endMs);
    line.snapshot = undefined;
    this.previous = line;
  }

  turns(): Turn[] {
    return this.lines.map(publish).filter((t) => !!t.text);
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
