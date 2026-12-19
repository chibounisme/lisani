import { expect, it } from "vitest";
import { totals, type UsageRecord, usageReport } from "./totals";

const now = new Date(2026, 2, 10, 13).getTime();
const opening: UsageRecord = {
  id: 1,
  sessionId: 1,
  createdMs: now,
  model: "gpt-realtime-2.1-mini",
  kind: "opening",
  durationMs: 0,
  costUsd: 0.001,
  tokens: { input: 200, output: 36, cached: 50, audioInput: 30, audioOutput: 20 },
};

it("keeps known costs, avoids counting cached or audio tokens twice, and distinguishes zero from missing", () => {
  const unknown = { ...opening, id: 2, costUsd: null, tokens: null };
  const partial = totals([opening, unknown, { ...opening, id: 3, costUsd: null }]);
  expect(partial).toMatchObject({
    cost: 0.001,
    priced: 1,
    replies: 3,
    sessions: 1,
    counted: 2,
    tokens: 472,
    counts: { input: 400, output: 72, cached: 100, audioInput: 60, audioOutput: 40 },
  });
  expect(totals([unknown])).toMatchObject({ cost: null, tokens: null });
  expect(totals([{ ...opening, costUsd: 0 }])).toMatchObject({ cost: 0, priced: 1 });
  expect(totals([])).toMatchObject({ cost: 0, tokens: 0, sessions: 0 });
});

it("splits models, sessions and voice tests and includes more than six answers and final feedback", () => {
  const records: UsageRecord[] = [
    opening,
    ...Array.from({ length: 8 }, (_, i) => ({
      ...opening,
      id: i + 2,
      kind: "answer" as const,
      durationMs: 17250,
    })),
    { ...opening, id: 10, kind: "feedback" },
    { ...opening, id: 11, sessionId: 11, model: "gpt-6-luna", costUsd: 0.00003 },
    { ...opening, id: 12, sessionId: 12, kind: "test" },
  ];
  const report = usageReport(records.reverse(), "week", "", now);
  expect(report.stats).toMatchObject({ sessions: 3, replies: 12, durationMs: 138000 });
  expect(report.stats.cost).toBeCloseTo(0.01103, 8);
  expect(report.models.map(({ id, stats }) => [id, stats.sessions, stats.replies])).toEqual([
    [opening.model, 2, 11],
    ["gpt-6-luna", 1, 1],
  ]);
  expect(report.sessions.map(({ first }) => first.kind)).toEqual(["test", "opening", "opening"]);
  expect(report.sessions[2]?.replies.at(-1)?.kind).toBe("feedback");
  const luna = usageReport(records, "week", "gpt-6-luna", now);
  expect(luna.stats).toMatchObject({ sessions: 1, replies: 1, cost: 0.00003 });
  expect(luna.models).toHaveLength(1);
  expect(luna.trend.at(-1)?.stats).toEqual(luna.stats);
});

it("groups a session that crosses midnight by the local date of its opening", () => {
  const midnight = new Date(2026, 2, 4).getTime();
  const records: UsageRecord[] = [
    { ...opening, createdMs: midnight - 1 },
    { ...opening, id: 2, kind: "answer", createdMs: midnight + 1 },
    { ...opening, id: 3, sessionId: 3, createdMs: midnight },
  ];
  const weekly = usageReport(records, "week", "", now);
  expect(weekly.trend).toHaveLength(7);
  expect(weekly.trend[0]).toMatchObject({ date: midnight, stats: { replies: 1 } });
  expect(weekly.stats.replies).toBe(1);
  const monthly = usageReport(records, "current", "", now);
  expect(monthly.trend).toHaveLength(10);
  expect(monthly.trend[2]?.stats.replies).toBe(2);
  expect(monthly.trend[3]?.stats.replies).toBe(1);
});

it("fills gaps between calendar months and omits activity outside a rolling 30 days", () => {
  const old = { ...opening, createdMs: new Date(2025, 11, 31, 23).getTime() };
  const records = [old, { ...opening, id: 2, sessionId: 2 }];
  const recent = usageReport(records, "month", "", now);
  expect(recent.trend).toHaveLength(30);
  expect(recent.stats.sessions).toBe(1);
  const all = usageReport(records, "all", "", now);
  expect(all.monthly).toBe(true);
  expect(all.trend.map(({ stats }) => stats.sessions)).toEqual([1, 0, 0, 1]);
});

it("reports Live duration separately from answer time, legacy tokens and voice tests", () => {
  const session: UsageRecord = {
    id: 2,
    sessionId: 2,
    createdMs: now,
    model: "gpt-live-1.2",
    kind: "live",
    answers: 3,
    activeMs: 60_000,
    videoMs: 30_000,
    durationMs: 40_000,
    tokens: null,
    costUsd: 0.06,
  };
  const trial = {
    ...session,
    id: 3,
    sessionId: 3,
    kind: "test" as const,
    answers: 0,
    activeMs: 2_000,
    videoMs: 0,
    durationMs: 0,
    costUsd: 0.0125,
  };
  const stats = totals([session, trial]);
  expect(stats).toMatchObject({
    live: 2,
    durationMs: 40_000,
    videoMs: 30_000,
    activeMs: 62_000,
    answers: 3,
    replies: 0,
    records: 2,
    sessions: 2,
    tokens: null,
    priced: 2,
  });
  expect(stats.cost).toBeCloseTo(0.0725);
  const mixed = usageReport([opening, session, trial], "week", "", now);
  expect(mixed.stats).toMatchObject({ records: 3, replies: 1, tokens: 236, answers: 3, priced: 3 });
  expect(mixed.stats.cost).toBeCloseTo(0.0735);
  expect(usageReport(mixed.rows, "week", session.model, now).stats).toEqual(stats);
});
