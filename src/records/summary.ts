import { wholeCall } from "../insights/review/coverage";
import { verdict } from "../insights/review/evidence";
import { deliverySummary } from "../insights/speech/measurements";
import { type Call, findingId, type Moment, type Outline } from "./call";

type Outcome = "goal" | "clarity" | "relevance";
export function disputed(call: Call, key: Outcome) {
  return call.decisions[`verdict-${key}`]?.state === "dismiss";
}
function excerpt(text?: string) {
  if (!text) return;
  const chars = Array.from(text.trim());
  if (chars.length <= 130) return text;
  const cut = chars.slice(0, 128).join("");
  return `${(cut.replace(/\s+\S*$/u, "") || cut).trimEnd()}…`;
}
export function outline(call: Call): Outline {
  const {
    id,
    status,
    createdMs,
    durationMs,
    scene,
    title,
    parentId,
    parentAt,
    language,
    video,
    speechMs,
    turns,
    ease,
  } = call;
  const review = call.previousReview ?? call.review;
  const source = call.previousReview ? { ...call, review } : call;
  const whole = wholeCall(source, review);
  function accepted(key: Outcome) {
    const claim = review?.[key];
    if (!whole || !claim || disputed(call, key)) return;
    const valid = verdict(source, claim, key, review.version);
    if (!valid) return;
    const turn = turns.find((t) => t.id === valid.turnId && t.speaker === "you");
    if (turn && turn.startMs >= 0 && turn.startMs < turn.endMs && turn.endMs <= durationMs)
      return { rating: valid.rating, at: turn.startMs, excerpt: excerpt(turn.text) };
  }
  const goal = accepted("goal");
  const clarity = accepted("clarity");
  const personal = [
    ...(review?.findings ?? []).map((f) => ({ ...f, id: findingId(f) })),
    ...call.moments,
  ]
    .filter((m) => call.decisions[m.id] && call.decisions[m.id]?.state !== "dismiss")
    .sort((a, b) => a.startMs - b.startMs);
  function line(at?: number, turnId?: string) {
    if (at === undefined) return;
    const matches = turns.filter(
      (t) =>
        t.speaker === "you" &&
        (turnId === undefined || t.id === turnId) &&
        t.startMs <= at &&
        t.endMs > at,
    );
    if (matches.length === 1) return excerpt(matches[0]?.text);
  }
  function example(m?: Moment) {
    return m && { kind: m.kind, atMs: m.startMs, quote: line(m.startMs, m.turnId) };
  }
  const delivery = deliverySummary(call);
  return {
    id,
    status,
    createdMs,
    durationMs,
    scene,
    title,
    parentId,
    parentAt,
    language,
    video,
    speechMs,
    ease,
    kept: example(personal.find((m) => call.decisions[m.id]?.state === "keep")),
    difficult: example(personal.find((m) => call.decisions[m.id]?.difficulty === "yes")),
    excerpts: {
      goal: goal?.excerpt,
      clarity: clarity?.excerpt,
      delivery: line(delivery?.atMs),
      pace: line(delivery?.pace?.atMs),
    },
    goalAt: goal?.at,
    clarityAt: clarity?.at,
    delivery,
    firstLine: excerpt(turns.find((t) => t.speaker === "you" && t.text)?.text),
    result: review && {
      model: review.model,
      version: review.version,
      state: review.state === "complete" && !whole ? "partial" : review.state,
      verifiedDurationMs: whole ? durationMs : undefined,
    },
    goal: goal?.rating,
    clarity: clarity?.rating,
  };
}
