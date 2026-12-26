import { expect, it } from "vitest";
import { type UsageRecord, usageReport } from "./totals";

const midnight = new Date(2026, 10, 1).getTime();
const day = 86_400_000;

const live: UsageRecord = {
  id: 1,
  sessionId: 1,
  createdMs: midnight - 1,
  kind: "live",
  model: "gpt-live-1.2",
  costUsd: 0.12,
  durationMs: 60000,
  activeMs: 120000,
  videoMs: 60000,
  answers: 1,
  tokens: null,
};
const review: UsageRecord = {
  id: 2,
  sessionId: 1,
  createdMs: midnight + 1,
  kind: "review",
  model: "gpt-6.3-astra",
  costUsd: 0.0456,
  durationMs: 0,
  tokens: { input: 3200, output: 500, cached: 0, cacheWrite: 0, audioInput: 0, audioOutput: 0 },
};

it("separates the caller from the reviewer without splitting the session at midnight", () => {
  const report = (model: string) => usageReport([review, live], "week", model, midnight + day);
  expect(report("").stats).toMatchObject({
    sessions: 1,
    records: 2,
    live: 1,
    requests: 1,
    reviews: 1,
    replies: 0,
    durationMs: 60000,
    activeMs: 120000,
    videoMs: 60000,
    answers: 1,
    tokens: 3700,
  });
  expect(report("").stats.cost).toBeCloseTo(0.1656);
  expect(report(live.model).stats).toMatchObject({
    sessions: 1,
    records: 1,
    cost: 0.12,
    tokens: null,
  });
  const astra = report(review.model);
  expect(astra.stats).toMatchObject({
    sessions: 1,
    records: 1,
    cost: 0.0456,
    activeMs: 0,
    durationMs: 0,
    videoMs: 0,
    answers: 0,
    tokens: 3700,
  });
  expect(astra.sessions[0]?.first).toMatchObject({
    model: review.model,
    createdMs: live.createdMs,
  });
  expect(astra.trend.find((point) => point.stats.records)?.date).toBe(
    new Date(2026, 9, 31).getTime(),
  );
  expect(usageReport([review, live], "current", review.model, midnight + day).rows).toEqual([]);
});

it("counts each priced review request, keeps interrupted charges unknown and never adds cache writes twice", () => {
  const toolRound = {
    ...review,
    id: 3,
    costUsd: 0.0336,
    tokens: {
      input: 3200,
      output: 500,
      cached: 2000,
      cacheWrite: 600,
      audioInput: 0,
      audioOutput: 0,
    },
  };
  const unknown = { ...review, id: 4, costUsd: null, tokens: null };
  const records = [live, review, toolRound, unknown];
  const { stats, models } = usageReport(records, "all", "", midnight + day);
  expect(stats.cost).toBeCloseTo(0.1992);
  expect(stats).toMatchObject({
    sessions: 1,
    records: 4,
    reviews: 3,
    replies: 0,
    priced: 3,
    counted: 2,
    tokens: 7400,
    counts: { cached: 2000, cacheWrite: 600 },
  });
  expect(models.find((row) => row.id === review.model)?.stats.cost).toBeCloseTo(0.0792);
  expect(usageReport([unknown], "all", "", midnight + day).stats.cost).toBeNull();
});

it("attributes a re-review to its new billing period while keeping one conversation", () => {
  const later = new Date(2026, 11, 5, 15).getTime();
  const retry = { ...review, id: 3, createdMs: later, costUsd: 0.06 };
  const video = { ...retry, id: 4, createdMs: later + 5000, costUsd: 0.03 };
  const records = [video, retry, review, live];
  for (const model of ["", review.model]) {
    const week = usageReport(records, "week", model, later + day);
    expect(week.stats).toMatchObject({ sessions: 1, reviews: 2, requests: 2, cost: 0.09 });
    expect(week.sessions[0]?.first).toMatchObject({ createdMs: later, kind: "review" });
    expect(week.trend.at(-2)?.stats).toEqual(week.stats);
  }
  const all = usageReport(records, "all", "", later + day);
  expect(all.stats).toMatchObject({ sessions: 1, reviews: 3, live: 1 });
  expect(all.stats.cost).toBeCloseTo(0.2556);
  expect(all.trend.map((period) => period.stats.records)).toEqual([2, 0, 2]);
  expect(usageReport(records, "current", live.model, later + day).rows).toEqual([]);
});
