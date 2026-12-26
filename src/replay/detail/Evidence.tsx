import type { Span } from "../../desktop";
import { useI18n } from "../../i18n/useI18n";
import { quality } from "../../insights/speech/measurements";
import { replyRate } from "../../insights/speech/pace";
import type { Call, Measured, Turn } from "../../records/call";
import { Button } from "../../ui/Button";
import { detail } from "./messages";

type Props = { call: Call; turn: Turn; play: (s: Span) => void };
export function Evidence({ call, turn, play, expanded }: Props & { expanded?: boolean }) {
  const { language, format } = useI18n();
  const copy = detail[language];
  const measures = call.measured.filter((m) => m.turnId === turn.id);
  const frames = call.review?.videoFrames.filter((t) => t >= turn.startMs && t < turn.endMs);
  return (
    <details className="delivery-evidence" open={expanded}>
      <summary>{copy.evidence}</summary>
      {!!frames?.length && (
        <p>
          {copy.frames} · {format.count(frames.length)}
        </p>
      )}
      {!measures.length && <p>{copy.noReading}</p>}
      {measures.map((m) => (
        <Reading key={m.startMs} {...{ call, turn, play }} m={m} single={measures.length === 1} />
      ))}
      <p>{copy.timingDetail}</p>
    </details>
  );
}

function Reading({ call, turn, play, m, single }: Props & { m: Measured; single: boolean }) {
  const { format, language, timing } = useI18n();
  const copy = detail[language];
  const { delivery: d } = m;
  const signal = quality(call, m);
  if (signal !== "usable") return <p>{copy[signal]}</p>;
  const pace = single ? replyRate(call.language, turn, m)?.rate : undefined;
  function absolute(range: Span) {
    return { startMs: m.startMs + range.startMs, endMs: m.startMs + range.endMs };
  }
  return (
    <>
      <p>
        {copy.speech} · <bdi>{timing.seconds(d.speechMs)}</bdi>
      </p>
      {pace !== undefined && (
        <p>
          {copy.pace} · {format.count(pace)}
        </p>
      )}
      {!!d.gaps.length && (
        <>
          <p>{copy.pause}</p>
          {d.gaps.map((g) => (
            <Button key={g.startMs} variant="link" onClick={() => play(absolute(g))}>
              <bdi>
                {format.duration(m.startMs + g.startMs)} · {timing.seconds(g.endMs - g.startMs)}
              </bdi>
            </Button>
          ))}
        </>
      )}
      {d.pitchChange && (
        <Button variant="link" onClick={() => d.pitchChange && play(absolute(d.pitchChange))}>
          <span>
            {copy.pitch} · <bdi>{format.decimal(d.pitchChange.semitones)}</bdi>&nbsp;
            {copy.semitones}
          </span>
        </Button>
      )}
      {d.ending && (
        <Button variant="link" onClick={() => d.ending && play(absolute(d.ending))}>
          <span>
            {copy.ending} · <bdi dir="ltr">{format.decimal(d.ending.differenceDb)}&nbsp;dB</bdi>{" "}
            {copy.change}
          </span>
        </Button>
      )}
    </>
  );
}
