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
  const whole = review?.state === "complete" && status === "complete";
  const accepted = (key: Outcome) =>
    whole && !disputed(call, key) ? review[key]?.rating : undefined;
  const personal = [
    ...(review?.findings ?? []).map((f) => ({ ...f, id: findingId(f) })),
    ...call.moments,
  ]
    .filter((m) => call.decisions[m.id] && call.decisions[m.id]?.state !== "dismiss")
    .sort((a, b) => a.startMs - b.startMs);
  const at = (key: Outcome) =>
    accepted(key) ? turns.find((t) => t.id === review?.[key]?.turnId)?.startMs : undefined;
  const line = (at?: number) =>
    at === undefined
      ? undefined
      : excerpt(turns.find((t) => t.speaker === "you" && t.startMs <= at && t.endMs > at)?.text);
  function example(m?: Moment) {
    return m && { kind: m.kind, atMs: m.startMs, quote: line(m.startMs) };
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
    difficult: example(
      personal.find((m) => m.kind !== "success" && call.decisions[m.id]?.difficulty === "yes"),
    ),
    excerpts: {
      goal: line(at("goal")),
      clarity: line(at("clarity")),
      delivery: line(delivery?.atMs),
      pace: line(delivery?.pace?.atMs),
    },
    goalAt: at("goal"),
    clarityAt: at("clarity"),
    delivery,
    firstLine: excerpt(turns.find((t) => t.speaker === "you" && t.text)?.text),
    result: review && { model: review.model, version: review.version, state: review.state },
    goal: accepted("goal"),
    clarity: accepted("clarity"),
  };
}
