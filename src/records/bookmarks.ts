import { type Assessment, type Call, findingId, type Moment } from "./call";

// Preserve the speaker's choice and its position after evidence changes.
// No superseded transcript, explanation or camera movement is retained.
export function preserve(call: Call, current: Moment[], older: Moment[]) {
  const result = [...current];
  const ids = new Set(result.map((m) => m.id));
  const turns = new Set(call.turns.map((t) => t.id));
  for (const item of older) {
    const { id, turnId, startMs, endMs } = item;
    if (ids.has(id) || startMs < 0 || endMs <= startMs || endMs > call.durationMs) continue;
    if (item.kind === "manual") result.push(item);
    else {
      const choice = call.decisions[id];
      if (
        item.kind === "movement" ||
        (!choice?.state && !choice?.difficulty) ||
        (turnId && !turns.has(turnId))
      )
        continue;
      result.push({ id, kind: "manual", turnId, startMs, endMs });
    }
    ids.add(id);
  }
  return result.sort((a, b) => a.startMs - b.startMs);
}

export function bookmarks(
  call: Call,
  before: Assessment | undefined,
  after: Assessment | undefined,
) {
  if (!before || before === after) return call.moments;
  const kept = new Set(after?.findings.map(findingId));
  const removed = before.findings
    .filter((f) => !kept.has(findingId(f)))
    .map((f) => ({ ...f, id: findingId(f) }));
  return preserve(call, call.moments, removed);
}
