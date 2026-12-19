export type UsageRecord = {
  id: number;
  sessionId: number;
  createdMs: number;
  model: string;
  kind: "live" | "opening" | "answer" | "feedback" | "test";
  durationMs: number;
  activeMs?: number;
  videoMs?: number;
  answers?: number;
  costUsd: number | null;
  tokens: {
    input: number;
    output: number;
    cached: number;
    audioInput: number;
    audioOutput: number;
  } | null;
};

export function groupBy<T, K>(rows: T[], key: (row: T) => K) {
  const groups = new Map<K, T[]>();
  for (const row of rows) {
    const id = key(row);
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  return groups;
}

export function totals(rows: UsageRecord[]) {
  const sessions = new Set<number>();
  let cost = 0;
  let priced = 0;
  let counted = 0;
  let durationMs = 0;
  let activeMs = 0;
  let videoMs = 0;
  let answers = 0;
  let live = 0;
  const tokens = { input: 0, output: 0, cached: 0, audioInput: 0, audioOutput: 0 };
  for (const row of rows) {
    sessions.add(row.sessionId);
    durationMs += row.durationMs;
    answers += row.answers ?? (row.kind === "answer" ? 1 : 0);
    if (row.activeMs !== undefined) {
      live++;
      activeMs += row.activeMs;
      videoMs += row.videoMs ?? 0;
    }
    if (row.costUsd !== null) {
      cost += row.costUsd;
      priced++;
    }
    if (row.tokens) {
      counted++;
      tokens.input += row.tokens.input;
      tokens.output += row.tokens.output;
      tokens.cached += row.tokens.cached;
      tokens.audioInput += row.tokens.audioInput;
      tokens.audioOutput += row.tokens.audioOutput;
    }
  }
  return {
    sessions: sessions.size,
    records: rows.length,
    replies: rows.length - live,
    live,
    answers,
    activeMs,
    videoMs,
    durationMs,
    cost: priced || !rows.length ? cost : null,
    priced,
    tokens: counted || !rows.length ? tokens.input + tokens.output : null,
    counted,
    counts: tokens,
  };
}

export type Totals = ReturnType<typeof totals>;

export const ranges = ["week", "month", "current", "all"] as const;
export type Range = (typeof ranges)[number];

function day(ms: number, offset = 0) {
  const date = new Date(ms);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset).getTime();
}

export function usageReport(records: UsageRecord[], range: Range, model: string, now: number) {
  const today = new Date(now);
  const start = {
    week: day(now, -6),
    month: day(now, -29),
    current: new Date(today.getFullYear(), today.getMonth(), 1).getTime(),
    all: -Infinity,
  }[range];
  const tomorrow = day(now, 1);
  // Group legacy replies and Live sessions by their local start date.
  const sessions = [];
  for (const [id, replies] of groupBy(records, (row) => row.sessionId)) {
    replies.sort((a, b) => a.id - b.id);
    const first = replies[0];
    if (!first || first.createdMs < start || first.createdMs >= tomorrow) continue;
    if (model && model !== first.model) continue;
    sessions.push({ id, first, replies, stats: totals(replies) });
  }
  sessions.sort((a, b) => b.first.createdMs - a.first.createdMs || b.id - a.id);
  const rows = sessions.flatMap((session) => session.replies);
  const models = Array.from(
    groupBy(rows, (row) => row.model),
    ([id, group]) => ({
      id,
      stats: totals(group),
    }),
  ).sort((a, b) => (b.stats.cost ?? -1) - (a.stats.cost ?? -1));
  const from = range === "all" ? day(sessions.at(-1)?.first.createdMs ?? now) : start;
  const monthly = from < day(now, -30);
  function bucket(ms: number) {
    const date = new Date(ms);
    return monthly ? new Date(date.getFullYear(), date.getMonth(), 1).getTime() : day(ms);
  }
  const byDate = groupBy(sessions, (session) => bucket(session.first.createdMs));
  const trend = [];
  const cursor = new Date(bucket(from));
  while (cursor.getTime() < tomorrow) {
    const date = cursor.getTime();
    trend.push({
      date,
      stats: totals(byDate.get(date)?.flatMap((session) => session.replies) ?? []),
    });
    if (monthly) cursor.setMonth(cursor.getMonth() + 1);
    else cursor.setDate(cursor.getDate() + 1);
  }
  return { rows, stats: totals(rows), sessions, models, trend, monthly };
}

export type Report = ReturnType<typeof usageReport>;
