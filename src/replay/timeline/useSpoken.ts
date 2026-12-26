import { useLayoutEffect, useMemo, useRef } from "react";
import type { Span } from "../../desktop";
import type { Turn } from "../../records/call";
import { fragments } from "../../records/fragments";

type Phrase = Span & { turn: Turn; from: number; to: number };

function phrases(turn: Turn) {
  const timing = fragments(turn);
  const parts: Phrase[] = [];
  if (!timing) return parts;
  for (const match of turn.text.matchAll(/\S+/gu)) {
    // A caption delta can split an Arabic or Latin word. Keep the whole word together.
    const token = match[0].replace(/\p{P}+$/u, "");
    if (!token) continue;
    const from = match.index;
    const to = from + match[0].length;
    const span = timing(from, from + token.length);
    if (!span) continue;
    const last = parts.at(-1);
    if (last && last.startMs === span.startMs && last.endMs === span.endMs) last.to = to;
    else parts.push({ turn, from, to, ...span });
  }
  return parts;
}

function visibleRange(list: HTMLElement, { turn, from, to }: Phrase) {
  const text = list.querySelector(`[data-turn="${CSS.escape(turn.id)}"] .utterance`);
  if (!text || text.textContent !== turn.text) return;
  const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let offset = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const end = offset + (node.textContent?.length ?? 0);
    if (offset <= from && from < end) range.setStart(node, from - offset);
    if (to <= end) {
      range.setEnd(node, to - offset);
      return range;
    }
    offset = end;
  }
}

function usePhrase(turn: Turn | undefined, at: number) {
  const parts = useMemo(() => (turn ? phrases(turn) : []), [turn]);
  return parts.find((p) => p.startMs <= at && at < p.endMs);
}

export function useSpoken(you: Turn | undefined, partner: Turn | undefined, at: number) {
  const list = useRef<HTMLOListElement>(null);
  const yours = usePhrase(you, at);
  const theirs = usePhrase(partner, at);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el || !CSS.highlights || typeof Highlight === "undefined") return;
    const selection = new Highlight();
    for (const part of [yours, theirs]) {
      const range = part && visibleRange(el, part);
      if (range) selection.add(range);
    }
    if (!selection.size) return;
    CSS.highlights.set("spoken", selection);
    return () => {
      CSS.highlights.delete("spoken");
    };
  }, [yours, theirs]);
  return list;
}
