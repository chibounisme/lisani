import type { Call, Range, Turn } from "../../../records/call";
import { addRange, covers, intersects, missingRanges, total } from "../../../records/intervals";
import { rate, readSound } from "../../../records/pcm";
import { possibleOverlap } from "../uncaptioned";
import { maxDelayMs, playbackDelay } from "./match";

type Stopped = () => boolean;
const windowMs = 5000;

function candidate(call: Call, turn: Turn) {
  return (
    turn.id === `missing-${turn.startMs}` &&
    turn.original === undefined &&
    possibleOverlap(call, turn) &&
    covers(call.ranges.you, turn) &&
    !call.turns.some((t) => t.speaker === "you" && t !== turn && intersects(t, turn)) &&
    !call.measures.some(
      (m) => ["mute", "clipping", "gap"].includes(m.kind) && intersects(m, turn),
    ) &&
    !call.gaps.some((g) => g.track !== "camera" && intersects(g, turn)) &&
    !call.review?.findings.some((f) => f.turnId === turn.id) &&
    !call.previousReview?.findings.some((f) => f.turnId === turn.id)
  );
}

async function matches(call: Call, turn: Turn, stopped: Stopped) {
  let lag: number | undefined;
  for (let at = turn.startMs; at < turn.endMs; at += windowMs) {
    if (stopped()) return false;
    const endMs = Math.min(turn.endMs, at + windowMs);
    const startMs = Math.max(turn.startMs, endMs - windowMs);
    const from = Math.max(0, startMs - maxDelayMs);
    const [mic, partner] = await Promise.all([
      readSound(call.id, startMs, endMs, "you"),
      readSound(call.id, from, endMs, "partner"),
    ]);
    if (stopped() || !covers(mic.ranges, { startMs, endMs })) return false;
    const delay = playbackDelay(mic.data, partner.data);
    if (delay === undefined || (lag !== undefined && delay !== lag)) return false;
    lag = delay;
    const ms = delay / (rate / 1000);
    const source = { startMs: Math.floor(startMs - ms), endMs: Math.ceil(endMs - ms) };
    if (
      !covers(partner.ranges, source) ||
      !covers(call.ranges.partner, source) ||
      call.gaps.some((g) => g.track === "partner" && intersects(g, source)) ||
      !call.partnerSpeech?.some(([a, b]) => a < source.endMs && b > source.startMs)
    )
      return false;
  }
  return true;
}

// Leave both recordings untouched. Remove attribution only for a synthetic
// blank whose entire signal was independently accounted for by playback.
export async function resolvePlayback(call: Call, stopped: Stopped) {
  if (!call.partnerSpeech?.length) return;
  const removed = new Set<string>();
  const matched: Range[] = [];
  for (const turn of call.turns) {
    if (stopped()) return;
    if (!candidate(call, turn)) continue;
    if (!(await matches(call, turn, stopped).catch(() => false))) continue;
    removed.add(turn.id);
    addRange(matched, turn.startMs, turn.endMs, 0);
  }
  if (!removed.size || stopped()) return;
  let speechMs = call.speechMs;
  const measures = call.measures.flatMap((m) => {
    if (m.kind !== "speech" && m.kind !== "quiet") return [m];
    const kept = missingRanges(m.startMs, m.endMs, matched);
    if (m.kind === "speech") speechMs -= m.endMs - m.startMs - total(kept);
    return kept.map(([startMs, endMs]) => ({ kind: m.kind, startMs, endMs }));
  });
  const playbackMatches = [...(call.playbackMatches ?? [])];
  for (const [a, b] of matched) addRange(playbackMatches, a, b, 0);
  return {
    playbackMatches,
    measures,
    speechMs: Math.max(0, speechMs),
    turns: call.turns.filter((t) => !removed.has(t.id)),
    measured: call.measured.filter((m) => !removed.has(m.turnId)),
  };
}
