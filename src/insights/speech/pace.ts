import type { Measured, Turn } from "../../records/call";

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

export function replyRate(language: string, turn: Turn, m: Measured) {
  const script = scriptFor(language);
  if (
    !script ||
    turn.speaker !== "you" ||
    !turn.text.trim() ||
    m.turnId !== turn.id ||
    Math.abs(turn.startMs - m.startMs) > 20 ||
    Math.abs(turn.endMs - m.endMs) > 20
  )
    return;
  const words = countWords(turn.text, script);
  const spanMs = m.delivery.spanMs;
  const rate = pace(words, spanMs);
  if (words && rate) return { words, spanMs, rate, atMs: turn.startMs };
}
