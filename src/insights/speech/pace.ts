import type { Call, Measured, Turn } from "../../records/call";
import { intersects } from "../../records/intervals";

const minimumRateMs = 5000;

function countWords(text: string, script: "Latin" | "Arabic") {
  text = text.normalize("NFC");
  const other =
    script === "Arabic" ? /[^\p{Script=Arabic}\P{Letter}]/u : /[^\p{Script=Latin}\P{Letter}]/u;
  if (other.test(text)) return null;
  return text.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’-][\p{L}\p{M}\p{N}]+)*/gu)?.length ?? 0;
}
export function wordsPerMinute(
  text: string,
  durationMs: number,
  script: "Latin" | "Arabic" = "Latin",
): number | null {
  return pace(countWords(text, script), durationMs);
}

export function pace(words: number | null, durationMs: number): number | null {
  if (
    words == null ||
    !Number.isSafeInteger(words) ||
    words < 8 ||
    durationMs < minimumRateMs ||
    !Number.isFinite(durationMs)
  )
    return null;
  return Math.round((words * 60_000) / durationMs);
}

export function gapRate(gaps: number, durationMs: number) {
  return durationMs < minimumRateMs ? null : (gaps * 60_000) / durationMs;
}

export function scriptFor(language: string) {
  if (language === "Arabic" || language === "Tunisian Arabic") return "Arabic";
  if (language === "English" || language === "French" || language === "Spanish") return "Latin";
}

export function replyRate(call: Call, turn: Turn, samples: Measured[]) {
  const script = scriptFor(call.language);
  if (
    !script ||
    turn.speaker !== "you" ||
    !turn.text.trim() ||
    !samples.length ||
    call.turns.some((t) => t.speaker === "you" && t.id !== turn.id && intersects(t, turn))
  )
    return;
  let spanMs = 0;
  let through = turn.startMs;
  for (const sample of samples) {
    if (sample.turnId !== turn.id || sample.startMs !== through) return;
    through = sample.endMs;
    spanMs += sample.delivery.spanMs;
  }
  if (through !== turn.endMs) return;
  const words = countWords(turn.text, script);
  const rate = pace(words, spanMs);
  if (words && rate) return { words, spanMs, rate, atMs: turn.startMs };
}
