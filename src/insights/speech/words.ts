import type { Span } from "../../desktop";
import type { Turn } from "../../records/call";
import { fragments } from "../../records/fragments";

type Token = { word: string; start: number; end: number };
type Match = Span & { text: string; kind: "repeat" | "filler" };
const joined = /^(?:[\s,،…‐‑–—-]|\.{3})+$/u;

function repeats(first: Token, next: Token, text: string) {
  const join = text.slice(first.end, next.start);
  if (first.word === next.word) return joined.test(join);
  return (
    Array.from(first.word).length === 1 &&
    next.word.startsWith(first.word) &&
    /^\s*[-‐‑–—]\s*$/u.test(join)
  );
}

function phraseEnd(tokens: Token[], start: number, text: string) {
  for (let width = 2; width <= 5 && start + width * 2 <= tokens.length; width++) {
    if (tokens[start]?.word !== tokens[start + width]?.word) continue;
    let length = 0;
    for (let i = start; i < tokens.length; i++) {
      const part = tokens[i],
        prior = tokens[i - 1];
      if (!part || part.word !== tokens[start + (length % width)]?.word || /\p{N}/u.test(part.word))
        break;
      if (length && prior && !joined.test(text.slice(prior.end, part.start))) break;
      length++;
    }
    if (length >= 2 * width) return start + length - (length % width) - 1;
  }
  return start;
}

// Captions can suggest a place to listen. They cannot establish a speech difficulty.
export function wordMatches(turn: Turn) {
  if (turn.speaker !== "you" || !turn.text) return [];
  const tokens: Token[] = [];
  for (const match of turn.text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
    tokens.push({
      word: match[0].normalize("NFC").toLowerCase(),
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  const at = fragments(turn);
  const matches: Match[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < tokens.length; i++) {
    const first = tokens[i];
    if (!first || !/^\p{L}[\p{L}\p{M}]*$/u.test(first.word)) continue;
    i = phraseEnd(tokens, i, turn.text);
    let last = tokens[i] ?? first;
    let next = tokens[i + 1];
    while (next && repeats(last, next, turn.text)) {
      last = next;
      i++;
      next = tokens[i + 1];
    }
    const kind = first !== last ? "repeat" : "filler";
    // أمم also means nations. Only an elongated spelling is unambiguous here.
    if (kind === "filler" && !/^(?:um+|uh+|erm+|euh+|[أا]م{3,})$/u.test(first.word)) continue;
    const span = at?.(first.start, last.end) ?? { startMs: turn.startMs, endMs: turn.endMs };
    const key = [kind, span.startMs, span.endMs].join("-");
    if (seen.has(key)) continue;
    seen.add(key);
    matches.push({ ...span, kind, text: turn.text.slice(first.start, last.end) });
  }
  return matches;
}
