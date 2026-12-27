export type Metering = {
  voiceMs: number;
  standbyMs: number;
  videoMs: number;
  reported: boolean;
};

export type UsageRecord = {
  id: number;
  sessionId: number;
  callId?: string;
  createdMs: number;
  model: string;
  kind: "live" | "opening" | "answer" | "feedback" | "review" | "test";
  durationMs: number;
  activeMs?: number;
  videoMs?: number;
  answers?: number;
  metering?: Metering;
  costUsd: number | null;
  tokens: {
    input: number;
    output: number;
    cached: number;
    cacheWrite?: number;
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
  let reviews = 0;
  const tokens = { input: 0, output: 0, cached: 0, cacheWrite: 0, audioInput: 0, audioOutput: 0 };
  for (const row of rows) {
    sessions.add(row.sessionId);
    if (row.kind === "review") reviews++;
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
      tokens.cacheWrite += row.tokens.cacheWrite ?? 0;
      tokens.audioInput += row.tokens.audioInput;
      tokens.audioOutput += row.tokens.audioOutput;
    }
  }
  return {
    sessions: sessions.size,
    records: rows.length,
    replies: rows.length - live - reviews,
    requests: rows.length - live,
    reviews,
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

const categories = ["calls", "reviews", "tests", "earlier"] as const;

function charges(rows: UsageRecord[]) {
  const groups = groupBy(rows, (row) => {
    if (row.kind === "live") return "calls";
    if (row.kind === "review") return "reviews";
    if (row.kind === "test") return "tests";
    return "earlier";
  });
  return categories.flatMap((id) => {
    const group = groups.get(id);
    return group ? [{ id, stats: totals(group) }] : [];
  });
}

export function day(ms: number, offset = 0) {
  const date = new Date(ms);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset).getTime();
}

function byModel(rows: UsageRecord[]) {
  return Array.from(
    groupBy(rows, (row) => row.model),
    ([id, group]) => ({
      id,
      stats: totals(group),
    }),
  ).sort((a, b) => (b.stats.cost ?? -1) - (a.stats.cost ?? -1));
}

function newest(a: { first: UsageRecord; id: number }, b: { first: UsageRecord; id: number }) {
  return b.first.createdMs - a.first.createdMs || b.id - a.id;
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
  const sessions = [];
  const activity: { date: number; row: UsageRecord }[] = [];
  for (const [id, group] of groupBy(records, (row) => row.sessionId)) {
    group.sort((a, b) => a.id - b.id);
    const anchor = group[0];
    if (!anchor) continue;
    // Keep a call spanning midnight together. A later re-review belongs to
    // the date it was requested, even when the original call was months ago.
    const end = anchor.createdMs + (anchor.activeMs ?? 0);
    const dateOf = (row: UsageRecord) =>
      row.kind === "review" && row.createdMs > end ? row.createdMs : anchor.createdMs;
    const replies = [];
    for (const row of group) {
      if (model && row.model !== model) continue;
      const date = dateOf(row);
      if (date < start || date >= tomorrow) continue;
      activity.push({ date, row });
      replies.push(row);
    }
    if (!replies[0]) continue;
    const first = { ...replies[0], createdMs: dateOf(replies[0]) };
    const callId =
      anchor.kind === "live" && anchor.id === id && id > 0 && Number.isSafeInteger(id)
        ? anchor.callId
        : undefined;
    sessions.push({
      id,
      callId,
      first,
      replies,
      stats: totals(replies),
      filtered: replies.length < group.length,
    });
  }
  sessions.sort(newest);
  const rows = sessions.flatMap((session) => session.replies);
  const from = range === "all" ? day(sessions.at(-1)?.first.createdMs ?? now) : start;
  const monthly = from < day(now, -30);
  function bucket(ms: number) {
    const date = new Date(ms);
    return monthly ? new Date(date.getFullYear(), date.getMonth(), 1).getTime() : day(ms);
  }
  const byDate = groupBy(activity, (entry) => bucket(entry.date));
  const trend = [];
  const cursor = new Date(bucket(from));
  while (cursor.getTime() < tomorrow) {
    const date = cursor.getTime();
    const entries = byDate.get(date)?.map((entry) => entry.row) ?? [];
    trend.push({ date, rows: entries, stats: totals(entries) });
    if (monthly) cursor.setMonth(cursor.getMonth() + 1);
    else cursor.setDate(cursor.getDate() + 1);
  }
  return {
    rows,
    stats: totals(rows),
    charges: charges(rows),
    sessions,
    models: byModel(rows),
    trend,
    monthly,
  };
}

export type Report = ReturnType<typeof usageReport>;
export type Session = Report["sessions"][number];

export function periodReport(report: Report, date?: number) {
  const point = report.trend.find((entry) => entry.date === date);
  if (!point) return { ...report, date: undefined };
  const groups = groupBy(point.rows, (row) => row.sessionId);
  const sessions: Session[] = [];
  for (const item of report.sessions) {
    const replies = groups.get(item.id);
    if (!replies?.[0]) continue;
    if (replies.length === item.replies.length) sessions.push(item);
    else {
      const first = replies[0].id === item.first.id ? item.first : replies[0];
      sessions.push({ ...item, first, replies, stats: totals(replies), filtered: true });
    }
  }
  return { ...point, sessions: sessions.sort(newest), models: byModel(point.rows) };
}
