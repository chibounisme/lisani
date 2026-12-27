import type { Span } from "../desktop";
import type { Call, Range, Turn } from "./call";
import { addRange, covers, intersects } from "./intervals";
import { crossedCaptions } from "./lateCaption";

type Speaker = Turn["speaker"];
type Burst = Span & { active: number };
type Activity = Record<Speaker, Burst[]>;
type Anchor = Span & { turn: Turn; shift: number; endShift: number };

function bursts(ranges: Range[]) {
  const merged: Range[] = [];
  for (const [a, b] of ranges) addRange(merged, a, b, 0);
  const result: Burst[] = [];
  for (const [startMs, endMs] of merged) {
    const last = result.at(-1);
    // Bridge brief pauses only for matching, never for counting speech.
    if (last && startMs - last.endMs <= 500) {
      last.active += endMs - startMs;
      last.endMs = endMs;
    } else result.push({ startMs, endMs, active: endMs - startMs });
  }
  return result;
}

function anchor(call: Call, turn: Turn, activity: Activity): Anchor | undefined {
  const { speaker, fragments } = turn;
  if (!turn.text.trim()) return;
  if (
    fragments &&
    (fragments
      .map((f) => f.text)
      .join("")
      .trim() !== turn.text ||
      fragments.some(
        (f) => f.startMs < turn.startMs || f.endMs > turn.endMs || f.startMs >= f.endMs,
      ))
  )
    return;
  const [burst, extra] = activity[speaker].filter((s) => intersects(s, turn));
  if (!burst || extra || burst.active * 2 < burst.endMs - burst.startMs) return;
  const shared = Math.min(turn.endMs, burst.endMs) - Math.max(turn.startMs, burst.startMs);
  if (shared * 2 < Math.max(turn.endMs - turn.startMs, burst.endMs - burst.startMs)) return;
  const shift = burst.startMs - turn.startMs;
  const endShift = burst.endMs - turn.endMs;
  if (Math.abs(shift - endShift) > 400) return;
  // Move fragment times together. Retain the end of a slightly longer recording.
  const startMs = burst.startMs;
  const endMs = Math.max(burst.endMs, turn.endMs + shift);
  const span = { startMs: Math.min(startMs, turn.startMs), endMs: Math.max(endMs, turn.endMs) };
  const other = speaker === "you" ? "partner" : "you";
  if (
    !covers(call.ranges.you, span) ||
    !covers(call.ranges.partner, span) ||
    activity[other].some((s) => intersects(s, span)) ||
    activity[speaker].some((s) => s !== burst && intersects(s, span)) ||
    call.measures.some(
      (m) => m.kind !== "speech" && m.kind !== "cameraOff" && intersects(m, span),
    ) ||
    call.turns.some(
      (t) =>
        t !== turn &&
        ((t.startMs >= span.startMs && t.startMs <= Math.max(startMs, turn.startMs)) ||
          intersects(t, t.speaker === speaker ? span : { startMs, endMs })),
    )
  )
    return;
  return { turn, shift, endShift, startMs, endMs };
}

function consistent(anchors: Anchor[], speaker: Speaker, other: Burst[]) {
  const group = anchors.filter((a) => a.turn.speaker === speaker).sort((a, b) => a.shift - b.shift);
  const median = group[Math.floor(group.length / 2)]?.shift;
  if (median === undefined) return [];
  const direction = speaker === "you" ? -1 : 1;
  // A delay must move both edges in the expected direction and recur within
  // roughly a caption interval. Each accepted turn keeps its own measured offset.
  const matches = group.filter(
    ({ shift, endShift }) =>
      shift * direction >= 500 &&
      shift * direction <= 1600 &&
      endShift * direction >= 200 &&
      Math.abs(shift - median) <= 240,
  );
  if (matches.length < 2 || matches.length * 3 < group.length * 2) return [];
  // Two pieces of a single reply cannot establish a delay on their own.
  const from = Math.min(...matches.map((m) => m.endMs));
  const through = Math.max(...matches.map((m) => m.startMs));
  return other.some((s) => s.active >= 240 && s.startMs >= from && s.endMs <= through)
    ? matches
    : [];
}

function repairCrossings(call: Call, activity: Activity, paired: Map<Turn, Anchor>) {
  const shifts = (speaker: Speaker) => {
    const offsets = Array.from(paired.values())
      .filter((a) => a.turn.speaker === speaker)
      .map((a) => a.shift);
    return offsets[Math.floor(offsets.length / 2)];
  };
  const user = shifts("you"),
    partner = shifts("partner");
  if (user === undefined || partner === undefined) return call.turns;
  let turns = call.turns;
  for (let i = 0; i + 3 < turns.length; i++) {
    const proposed = crossedCaptions(turns, i);
    if (!proposed) continue;
    const candidate = {
      ...call,
      turns: [...turns.slice(0, i), ...proposed, ...turns.slice(i + 4)],
    };
    const answer = anchor(candidate, proposed[0], activity);
    const reply = anchor(candidate, proposed[1], activity);
    if (
      !answer ||
      !reply ||
      answer.endMs > reply.startMs ||
      Math.abs(answer.shift - user) > 240 ||
      Math.abs(reply.shift - partner) > 240 ||
      answer.endShift > -200 ||
      reply.endShift < 200
    )
      continue;
    turns = candidate.turns;
    paired.set(answer.turn, answer);
    paired.set(reply.turn, reply);
    i++;
  }
  return turns;
}

// Only a freshly sealed journal can establish the clock relationship. Never
// retime an archived transcript or invalidate a saved measurement or decision.
export function alignTurns(call: Call): Turn[] {
  if (
    call.status !== "live" ||
    call.review ||
    call.previousReview ||
    call.recoveredRanges ||
    call.recoveredDurationMs !== undefined ||
    call.languageEdited ||
    call.turns.some((t) => t.original !== undefined) ||
    Object.keys(call.decisions).length ||
    call.measured.length ||
    call.moments.length ||
    call.takes.length ||
    call.playbackMatches?.length ||
    call.gaps.some((gap) => gap.track !== "camera")
  )
    return call.turns;
  const activity: Activity = {
    you: bursts(
      call.measures.flatMap((m): Range[] => (m.kind === "speech" ? [[m.startMs, m.endMs]] : [])),
    ),
    partner: bursts(call.partnerSpeech ?? []),
  };
  const anchors = call.turns.flatMap((t) => anchor(call, t, activity) ?? []);
  const input = consistent(anchors, "you", activity.partner);
  if (!input.length) return call.turns;
  const paired = new Map(
    [...input, ...consistent(anchors, "partner", activity.you)].map((a) => [a.turn, a]),
  );
  return repairCrossings(call, activity, paired).map((t) => {
    const match = paired.get(t);
    if (!match) return t;
    const { startMs, endMs, shift } = match;
    const fragments = t.fragments?.map((f) => ({
      ...f,
      startMs: f.startMs + shift,
      endMs: f.endMs + shift,
    }));
    return { ...t, startMs, endMs, fragments };
  });
}
