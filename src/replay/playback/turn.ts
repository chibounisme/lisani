import type { Span } from "../../desktop";
import { possibleOverlap } from "../../insights/speech/uncaptioned";
import type { Call, Range, Turn } from "../../records/call";
import { addRange } from "../../records/intervals";

export const contextMs = 800;
const edgeMs = 220;
const briefPauseMs = 400;

// Live captions describe when words were recognized. The recorded sound can
// start earlier at the microphone or arrive later on the partner track.
export function turnAudio(call: Call, turn: Turn): Span {
  let from = 0;
  let through = call.durationMs;
  function limit({ startMs, endMs }: Span) {
    if (endMs <= turn.startMs) from = Math.max(from, endMs);
    if (startMs >= turn.endMs) through = Math.min(through, startMs);
  }
  for (const other of call.turns) {
    if (other.speaker !== turn.speaker || other.id === turn.id) continue;
    // A missing caption may be the beginning or end of this very line.
    if (other.text || possibleOverlap(call, other)) limit(other);
  }
  const previous = from;
  const next = through;
  const before = turn.startMs - contextMs;
  const after = turn.endMs + contextMs;
  const speech: Range[] = [];
  function audible(a: number, b: number) {
    // Consecutive captions can split a continuous sound. Allow a little
    // overlap at that edge before applying hard recording boundaries.
    if (a < previous && b > previous && b >= before)
      from = Math.max(0, previous - contextMs, a - edgeMs);
    if (a < next && b > next && a <= after)
      through = Math.min(call.durationMs, next + contextMs, b + edgeMs);
    addRange(speech, a, b, briefPauseMs);
  }
  // Uncaptioned rows already come from measured activity on this track.
  let start = turn.startMs - edgeMs;
  let end = turn.endMs + edgeMs;
  if (turn.text) {
    if (turn.speaker === "you") {
      for (const m of call.measures) if (m.kind === "speech") audible(m.startMs, m.endMs);
    } else {
      for (const [a, b] of call.partnerSpeech ?? []) audible(a, b);
    }
    start = before;
    end = after;
    let matched = false;
    for (const [a, b] of speech) {
      if (b < before || b <= from) continue;
      if (a >= through) break;
      if (a > after) {
        // A short remote caption can finish before the audio arrives.
        if (!matched && turn.speaker === "partner" && a <= after + contextMs) end = b + edgeMs;
        break;
      }
      matched = true;
      start = Math.min(start, a - edgeMs);
      end = Math.max(end, b + edgeMs);
    }
  }
  for (const gap of call.gaps) if (gap.track === turn.speaker) limit(gap);
  if (turn.speaker === "you") {
    for (const m of call.measures) if (m.kind === "mute" || m.kind === "gap") limit(m);
    for (const [startMs, endMs] of call.playbackMatches ?? []) limit({ startMs, endMs });
  }
  return { startMs: Math.max(from, start), endMs: Math.min(through, end) };
}
