import { expect, it } from "vitest";
import { periodReport, type UsageRecord, usageReport } from "./totals";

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

it("keeps a verified saved call link when the filters only include a later review", () => {
  const rerun = { ...review, id: 3, createdMs: midnight + day * 10 };
  const records = [rerun, review, { ...live, callId: "call-31" }];
  const report = usageReport(records, "week", review.model, rerun.createdMs);
  expect(report.sessions[0]).toMatchObject({ callId: "call-31", filtered: true, replies: [rerun] });
  expect(report.charges).toMatchObject([{ id: "reviews", stats: { cost: 0.0456 } }]);
  for (const root of [live, { ...review, callId: "stale" }, { ...live, id: 8, callId: "child" }]) {
    const item = usageReport([root], "all", "", rerun.createdMs).sessions[0];
    expect(item?.callId).toBeUndefined();
  }
});

it("counts each request once, separates tests and preserves unknown and zero charges", () => {
  const records: UsageRecord[] = [
    live,
    review,
    { ...review, id: 3, costUsd: null, tokens: null },
    { ...live, id: 4, sessionId: 4, kind: "test", costUsd: 0 },
    { ...review, id: 5, sessionId: 5, kind: "feedback", costUsd: null },
  ];
  const report = usageReport(records, "all", "", midnight + day);
  expect(
    report.charges.map(({ id, stats }) => [id, stats.cost, stats.records, stats.priced]),
  ).toEqual([
    ["calls", 0.12, 1, 1],
    ["reviews", 0.0456, 2, 1],
    ["tests", 0, 1, 1],
    ["earlier", null, 1, 0],
  ]);
  expect(report.stats.cost).toBeCloseTo(0.1656);
});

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

it("counts a later review on the day it was requested even if the call crossed midnight", () => {
  const end = live.createdMs + (live.activeMs ?? 0);
  const within = { ...review, createdMs: end };
  const after = { ...review, createdMs: end + 1, id: 3 };
  const later = { ...review, createdMs: midnight + 18 * 3600000, id: 4 };
  const rows = [later, within, after, live];
  const report = usageReport(rows, "current", "", midnight + day);
  expect(report.rows).toEqual([after, later]);
  expect(report.sessions[0]?.first.createdMs).toBe(after.createdMs);
  expect(report.sessions[0]?.filtered).toBe(true);
  expect(report.trend[0]?.stats).toMatchObject({ requests: 2, sessions: 1 });
  const all = usageReport(rows, "all", "", midnight + day);
  expect(all.sessions).toHaveLength(1);
  expect(all.trend.map(({ stats }) => stats.records)).toEqual([2, 2, 0]);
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

it("a chart month shows only the charges behind that bar, including a linked re-review", () => {
  const later = new Date(2026, 11, 5, 15).getTime();
  const rerun = { ...review, id: 3, createdMs: later, costUsd: 0.01 };
  const report = usageReport(
    [{ ...live, callId: "saved-1" }, review, rerun],
    "all",
    "",
    later + day,
  );
  const selected = periodReport(report, new Date(2026, 11, 1).getTime());
  expect(selected.rows).toEqual([rerun]);
  expect(selected.sessions[0]).toMatchObject({
    id: 1,
    callId: "saved-1",
    filtered: true,
    replies: [rerun],
    first: rerun,
  });
  expect(selected.models).toMatchObject([{ id: review.model, stats: { cost: 0.01 } }]);
  expect(periodReport(report, new Date(2026, 10, 1).getTime()).sessions).toEqual([]);
  expect(periodReport(report, undefined).sessions[0]?.replies).toHaveLength(3);
});
