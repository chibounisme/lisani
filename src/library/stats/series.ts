import { pace, scriptFor } from "../../insights/speech/pace";
import type { Outline } from "../../records/call";
import { spoken } from "../entries";

export const metrics = ["goal", "clarity", "delivery", "ease"] as const;
export type Metric = (typeof metrics)[number] | "pace";
export type Reading = "yes" | "partly" | "no" | "easy" | "mixed" | "hard" | number;
type Point = { call: Outline; value: Reading; at?: number };
type Reviewer = NonNullable<Outline["result"]>;
type Reviewed = { points: Point[]; reviewer: Reviewer };
export type Series = { points: Point[]; reviewer?: Reviewer; choices?: Reviewed[] };
export type Group = {
  key: string;
  latest: Outline;
  bookmarks: Outline[];
  count: number;
  series: Record<Metric, Series>;
};

function measured(call: Outline, metric: "delivery" | "pace"): Point | undefined {
  const sample = call.delivery;
  if (
    !sample ||
    !Number.isSafeInteger(sample.spanMs) ||
    sample.spanMs < 5000 ||
    sample.spanMs > call.durationMs ||
    !Number.isSafeInteger(sample.speechMs) ||
    sample.speechMs <= 0 ||
    sample.speechMs > sample.spanMs
  )
    return;
  const measure = metric === "pace" ? sample.pace : sample;
  if (
    !measure ||
    !Number.isSafeInteger(measure.atMs) ||
    measure.atMs < 0 ||
    measure.atMs >= call.durationMs
  )
    return;
  const at = measure.atMs;
  if (metric === "pace") {
    const rate = sample.pace;
    if (
      !rate ||
      !scriptFor(call.language) ||
      !Number.isSafeInteger(rate.spanMs) ||
      rate.spanMs > sample.spanMs
    )
      return;
    const value = pace(rate.words, rate.spanMs);
    if (value) return { call, value, at };
    return;
  }
  if (!Number.isInteger(sample.pauses) || sample.pauses < 0) return;
  return { call, value: (60_000 * sample.pauses) / sample.spanMs, at };
}

function observation(call: Outline, metric: Metric): Point | undefined {
  if (metric === "ease") {
    const value = call.ease;
    if (value === "easy" || value === "mixed" || value === "hard") return { call, value };
    return;
  }
  if (metric === "delivery" || metric === "pace") return measured(call, metric);
  const value = call[metric];
  const at = metric === "goal" ? call.goalAt : call.clarityAt;
  if (call.result?.state !== "complete" || at === undefined || !(at >= 0 && at < call.durationMs))
    return;
  if (value === "yes" || value === "partly" || value === "no") return { call, value, at };
}

export function reviewerKey(reviewer: Reviewer) {
  return `${reviewer.model}/${reviewer.version}`;
}

function collect(calls: Outline[], metric: Metric): Series {
  const points: Point[] = [];
  const reviews = new Map<string, Reviewed>();
  for (const call of calls) {
    const point = observation(call, metric);
    if (!point) continue;
    if ((metric === "goal" || metric === "clarity") && call.result) {
      const key = reviewerKey(call.result);
      const existing = reviews.get(key);
      if (existing) existing.points.push(point);
      else reviews.set(key, { reviewer: call.result, points: [point] });
    } else {
      points.push(point);
    }
  }
  const choices = [...reviews.values()];
  const primary = choices.find((s) => s.points.length >= 2) ?? choices[0];
  return primary ? { ...primary, choices } : { points };
}

function languageKey(value: string) {
  const name = spoken(value, "en").trim().toLowerCase();
  if (!name || /^(unknown|mixed|undetermined|unspecified|multiple languages|und)\b/.test(name))
    return;
  return name.normalize("NFC");
}

export function groups(calls: Outline[]): Group[] {
  const seen = new Set<string>();
  const buckets = new Map<string, Outline[]>();
  for (const call of [...calls].sort((a, b) => b.createdMs - a.createdMs)) {
    if (seen.has(call.id)) continue;
    seen.add(call.id);
    if (call.parentId || call.status !== "complete" || !(call.durationMs > 0)) continue;
    const language = languageKey(call.language);
    const scene = call.scene.situation.trim().normalize("NFC");
    const listener =
      typeof call.scene.listener === "string" ? call.scene.listener.trim().normalize("NFC") : "";
    if (!language || !scene || !listener) continue;
    const key = JSON.stringify([scene, listener, language]);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(call);
    else buckets.set(key, [call]);
  }
  const results: Group[] = [];
  for (const [key, bucket] of buckets) {
    const latest = bucket[0];
    if (!latest) continue;
    results.push({
      key,
      latest,
      count: bucket.length,
      bookmarks: bucket.filter((c) =>
        [c.kept, c.difficult].some((m) => m && m.atMs >= 0 && m.atMs < c.durationMs),
      ),
      series: {
        goal: collect(bucket, "goal"),
        clarity: collect(bucket, "clarity"),
        delivery: collect(bucket, "delivery"),
        pace: collect(bucket, "pace"),
        ease: collect(bucket, "ease"),
      },
    });
  }
  return results;
}

export function initial(groups: Group[]) {
  for (const count of [2, 1]) {
    for (const group of groups) {
      const metric = metrics.find(
        (key) => key !== "ease" && group.series[key].points.length >= count,
      );
      if (metric) return { group, metric };
    }
  }
  return { group: groups[0], metric: "goal" as Metric };
}

export function positive(points: Point[]) {
  return points.filter((p) => p.value === "yes" || p.value === "easy").length;
}

export function median(points: Point[]) {
  const values = points
    .flatMap((p) => (typeof p.value === "number" ? [p.value] : []))
    .sort((a, b) => a - b);
  const i = Math.floor(values.length / 2);
  const middle = values[i];
  if (middle === undefined) return;
  return values.length % 2 ? middle : ((values[i - 1] ?? middle) + middle) / 2;
}
