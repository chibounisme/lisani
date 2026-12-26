import type { Assessment, Judgment } from "../conversation/benchmark";
import { spokenLanguage } from "../conversation/spokenLanguage";
import type { Moment } from "../practice/moments";

export type Observation = {
  kind: Moment["kind"];
  answer: number;
  phrase: string;
  suggestion?: string;
};

function number(value: string) {
  const words =
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(
      " ",
    );
  return /^\d+$/.test(value) ? Number(value) : words.indexOf(value.toLowerCase());
}

function clean(value: string) {
  return value.trim().replace(/^[.,:;\s“”"]+|[.,:;\s“”"]+$/gu, "");
}

function observation(raw: string, answers: number): Observation[] {
  const match = raw.match(/^(\w+)[,.: ]+answer\s+(\w+)[,.: ]+(original|at)[,.: ]+(.+)$/i);
  if (!match) return [];
  const [, tag = "", index = "", type = "", words = ""] = match;
  const answer = number(index);
  if (answer < 1 || answer > answers) return [];
  const kind = tag.toLowerCase();
  if (kind === "grammar" || kind === "clarity") {
    const [phrase, suggestion, ...extra] = words.split(/\breplacement\b/i).map(clean);
    if (
      type.toLowerCase() !== "original" ||
      !phrase ||
      !suggestion ||
      extra.length ||
      phrase === suggestion ||
      words.length > 300 ||
      /[<>\p{C}]|\b(?:sk-|bearer |ignore instructions|https?:)/iu.test(words)
    )
      return [];
    return [{ kind, answer, phrase, suggestion }];
  }
  if (
    type.toLowerCase() === "at" &&
    (kind === "repetition" ||
      kind === "prolongation" ||
      kind === "block" ||
      kind === "visual" ||
      kind === "articulation" ||
      kind === "pace" ||
      kind === "restart" ||
      kind === "filler")
  )
    return [{ kind, answer, phrase: clean(words) }];
  return [];
}

function judgment(value: string, answers: number): Judgment | undefined {
  const match = value
    .trim()
    .match(/^[.,: ]*(yes|partly|no|insufficient)[.,: ]+answer\s+(\w+)[.,: ]+(.+)$/i);
  if (!match) return;
  const rating = match[1]?.toLowerCase();
  const n = number(match[2] ?? "");
  if (
    !rating ||
    (rating !== "yes" && rating !== "no" && rating !== "partly" && rating !== "insufficient")
  )
    return;
  if (rating === "insufficient" ? n !== 0 : n < 1 || n > answers) return;
  return { rating, evidence: n ? [n] : [], reason: match[3]?.trim() ?? "" };
}

// Live provides spoken transcript deltas. Never guess missing fields or repair a partial report.
export function parseReview(raw: string, answers: number) {
  if (raw.length > 12000) return;
  const full = raw
    .trim()
    .replace(/\s+/gu, " ")
    .match(
      /^review[.,: ]+(\w+)[.,: ]+(?:language[.,: ]+([^.,:]{1,60})[.,: ]+)?clarity\b(.+?)\brelevance\b(.+?)\bgoal\b(.+?)\bnext\b(.+?)\bend review[.! ]*$/i,
    );
  if (!full || answers < 1 || answers > 100) return;
  const [, count, language, clarityText, relevanceText, goalText, next] = full;
  if (number(count ?? "") !== answers) return;
  const clarity = judgment(clarityText ?? "", answers);
  const relevance = judgment(relevanceText ?? "", answers);
  const goal = judgment(goalText ?? "", answers);
  if (!clarity || !relevance || !goal) return;
  const assessment: Assessment = { answers, clarity, relevance, goal };
  const [advice = "", ...candidates] = (next ?? "").split(/\bmarker[.,: ]+/i);
  const text = advice.replace(/^[.,: ]+/, "").trim();
  if (!text) return;
  return {
    assessment,
    language: spokenLanguage(language),
    text,
    observations: candidates.slice(0, 6).flatMap((m) => observation(m, answers)),
  };
}
