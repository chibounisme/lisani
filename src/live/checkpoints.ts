import type { Response } from "../conversation/benchmark";
import type { SpokenLanguage } from "../conversation/spokenLanguage";
import type { Segment } from "../desktop";
import { type Moment, visualEvidence } from "../practice/moments";
import type { Answer } from "../practice/useAnswers";
import type { Observation } from "./analysis";

export function phrases(deltas: Segment[], offset: number, duration: number) {
  const result: Segment[] = [];
  for (const delta of deltas) {
    const startMs = Math.max(0, Math.round(delta.startMs - offset));
    const endMs = Math.min(duration, Math.round(delta.endMs - offset));
    if (startMs >= endMs) continue;
    const last = result.at(-1);
    if (
      last &&
      (startMs < last.endMs ||
        !/^\s/u.test(delta.text) ||
        (endMs - last.startMs < 2400 && startMs - last.endMs < 500))
    ) {
      last.text += delta.text;
      last.endMs = Math.max(last.endMs, endMs);
    } else result.push({ startMs, endMs, text: delta.text });
  }
  return result
    .map((item) => ({ ...item, text: item.text.trim() }))
    .filter((item) => item.text.length);
}

function matching(segments: Segment[], quote: string) {
  if (!quote) return;
  const matches = segments.filter((s) => s.text.toLowerCase().includes(quote.toLowerCase()));
  const segment = matches[0];
  if (!segment || matches.length !== 1) return;
  const index = segment.text.toLowerCase().indexOf(quote.toLowerCase());
  if (index !== segment.text.toLowerCase().lastIndexOf(quote.toLowerCase())) return;
  const original = segment.text.slice(index, index + quote.length);
  if (
    /[\p{L}\p{N}]/u.test(segment.text.charAt(index - 1) + segment.text.charAt(index + quote.length))
  )
    return;
  return { segment, original };
}

export function checkpoints(answer: Answer, observations: Observation[] = []) {
  if (answer.take.interrupted || answer.delivery?.signal !== "usable" || answer.corrected)
    return [];
  const moments: Moment[] = [];
  const { segments, delivery } = answer;
  function add(moment: Moment) {
    if (
      !moments.some(
        (m) =>
          m.kind === moment.kind && m.startMs === moment.startMs && m.original === moment.original,
      )
    )
      moments.push(moment);
  }
  for (const { kind, phrase, suggestion } of observations) {
    const found = matching(segments, phrase);
    if (!found) continue;
    const {
      segment: { startMs, endMs },
      original,
    } = found;
    if (kind === "visual" || kind === "block") {
      const gaps = delivery.gaps.filter(
        (g) => g.endMs >= startMs - 500 && g.endMs <= Math.min(endMs, startMs + 650),
      );
      const gap = gaps[0];
      if (!gap || gaps.length !== 1) continue;
      if (kind === "visual" && !visualEvidence(answer.frames, gap)) continue;
      add({ kind, ...gap });
    } else if (kind === "articulation") {
      if (visualEvidence(answer.frames, found.segment)) add({ kind, startMs, endMs });
    } else if (kind === "grammar" || kind === "clarity") {
      if (suggestion && original !== suggestion)
        add({ kind, startMs, endMs, original, suggestion });
    } else add({ kind, startMs, endMs });
  }
  for (const { startMs, endMs, text } of segments) {
    // Preserve partial-word runs. A repeat can also be intentional, so invite confirmation.
    if (/(?:^|[^\p{L}])(\p{L}{1,4})(?:[-‐‑]+\s*\1|\s+\1(?!\p{L}))/iu.test(text))
      add({ kind: "repetition", startMs, endMs });
    if (/(?:^|[^\p{L}])(?:umm+|uh+|erm+|euh+|أمم+)(?!\p{L})/iu.test(text))
      add({ kind: "filler", startMs, endMs });
  }
  for (const gap of delivery.gaps) {
    if (
      !moments.some((m) => (m.kind === "visual" || m.kind === "block") && m.startMs === gap.startMs)
    )
      add({ kind: "pause", ...gap });
  }
  return moments.slice(0, 12).sort((a, b) => a.startMs - b.startMs);
}

export function reviewed(list: Response[], observations: Observation[], language: SpokenLanguage) {
  const offset = list.at(-1)?.offset;
  return list.map((item) => {
    if (item.offset !== offset || item.answer.corrected || !item.completed) return item;
    const cues = observations.filter((c) => c.answer === item.number - item.offset);
    if (!cues.length) return { ...item, language };
    return {
      ...item,
      language,
      answer: { ...item.answer, moments: checkpoints(item.answer, cues) },
    };
  });
}
