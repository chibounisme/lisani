import type { Span } from "../../desktop";
import { useI18n } from "../../i18n/useI18n";
import { replyMeasurements } from "../../insights/speech/measurements";
import type { Call, Turn } from "../../records/call";
import { Button } from "../../ui/Button";
import { detail } from "./messages";

type Props = { call: Call; turn: Turn; play: (s: Span) => void };
export function Evidence({ call, turn, play, expanded }: Props & { expanded?: boolean }) {
  const { language, format, timing } = useI18n();
  const copy = detail[language];
  const { measures, duration, complete, ranges, pace } = replyMeasurements(call, turn);
  const pauses = measures.flatMap((m) => m.delivery.gaps.map((g) => absolute(m.startMs, g)));
  const last = measures.at(-1);
  const tail = last?.endMs === turn.endMs ? last : undefined;
  const pitch = tail?.delivery.pitchChange;
  const ending = tail?.delivery.ending;
  const frames = call.review?.videoFrames.filter((t) => t >= turn.startMs && t < turn.endMs);
  if (!turn.text && !duration && !frames?.length) return null;
  return (
    <details className="delivery-evidence" open={expanded}>
      <summary>{copy.evidence}</summary>
      {!!frames?.length && <p>{copy.frames(format.count(frames.length))}</p>}
      {!duration ? (
        <p>{call.measured.some((m) => m.turnId === turn.id) ? copy.signal : copy.noReading}</p>
      ) : complete ? (
        <p>{copy.speech(timing.seconds(duration))}</p>
      ) : (
        <>
          <p>{copy.partialSpeech(timing.seconds(duration))}</p>
          {ranges.map(([startMs, endMs]) => (
            <Button key={startMs} variant="link" onClick={() => play({ startMs, endMs })}>
              {copy.measuredRange(format.precise(startMs), format.precise(endMs))}
            </Button>
          ))}
        </>
      )}
      {pace !== undefined && <p>{copy.pace(format.count(pace))}</p>}
      {!!pauses.length && (
        <>
          <p>{copy.pause}</p>
          {pauses.map((g) => (
            <Button key={g.startMs} variant="link" onClick={() => play(g)}>
              <bdi>
                {format.precise(g.startMs)} · {timing.seconds(g.endMs - g.startMs)}
              </bdi>
            </Button>
          ))}
        </>
      )}
      {tail && pitch && pitch.endMs <= tail.endMs - tail.startMs && (
        <Button variant="link" onClick={() => play(absolute(tail.startMs, pitch))}>
          <span>{copy.pitch(format.decimal(pitch.semitones))}</span>
        </Button>
      )}
      {tail && ending && ending.endMs <= tail.endMs - tail.startMs && (
        <Button variant="link" onClick={() => play(absolute(tail.startMs, ending))}>
          <span>{copy.ending(format.decimal(ending.differenceDb))}</span>
        </Button>
      )}
      {!!duration && <p>{pace === undefined ? copy.durationDetail : copy.timingDetail}</p>}
    </details>
  );
}

function absolute(offset: number, range: Span) {
  return { startMs: offset + range.startMs, endMs: offset + range.endMs };
}
