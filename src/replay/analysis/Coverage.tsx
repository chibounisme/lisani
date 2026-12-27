import { practice } from "../../i18n/practice";
import { useI18n } from "../../i18n/useI18n";
import {
  type Assessment,
  type Call,
  type Range,
  reviewerName,
  type Turn,
} from "../../records/call";
import { addRange } from "../../records/intervals";
import { Button } from "../../ui/Button";
import { locate, type Selection } from "../timeline/notes";
import { messages } from "./messages";

export function Coverage({ call, inspect }: { call: Call; inspect: (s: Selection) => void }) {
  const { language, format } = useI18n();
  const copy = messages[language];
  const { review } = call;
  const room = practice[language];
  const label = format.precise;
  function ranges(list: Range[] | Turn[], name: string) {
    if (!list.length) return;
    return (
      <div className="evidence-ranges">
        <span>{name}</span>
        {list.map((item) => {
          const [startMs, endMs] = Array.isArray(item) ? item : [item.startMs, item.endMs];
          const turn = Array.isArray(item) ? undefined : item;
          return (
            <Button
              key={turn?.id ?? startMs}
              variant="link"
              onClick={() =>
                inspect(turn ? { turn, span: turn } : locate(call, { startMs, endMs }))
              }
            >
              <bdi dir="ltr">
                {label(startMs)} – {label(endMs)}
              </bdi>
            </Button>
          );
        })}
      </div>
    );
  }
  function reviewed(result: Assessment) {
    return (
      <div className="review-coverage">
        <p>
          <bdi>{reviewerName(result.model)}</bdi> · {copy[result.state]}
        </p>
        {ranges(result.checked, copy.checked)}
        {ranges(result.missing, copy.missing)}
        {ranges(result.audioMissing ?? [], copy.audioMissing)}
        {ranges(result.audioRanges ?? [], copy.audio)}
        {call.video &&
          (result.videoFrames.length ? (
            <details>
              <summary>
                {copy.video} ({format.count(result.videoFrames.length)})
              </summary>
              {result.videoFrames.map((at) => (
                <Button
                  key={at}
                  variant="link"
                  onClick={() =>
                    inspect(
                      locate(call, { startMs: at, endMs: Math.min(call.durationMs, at + 400) }),
                    )
                  }
                >
                  <bdi dir="ltr">{label(at)}</bdi>
                </Button>
              ))}
            </details>
          ) : (
            <p>{result.video ? copy.videoUnknown : copy.videoLocal}</p>
          ))}
      </div>
    );
  }
  return (
    <details open={review?.state === "partial" || call.status === "partial"}>
      <summary>{copy.coverage}</summary>
      {call.status === "partial" && <p>{copy.incomplete}</p>}
      {call.previousReview && reviewed(call.previousReview)}
      {review && reviewed(review)}
      {(["you", "partner", "camera"] as const).map((track) => {
        const gaps: Range[] = [];
        for (const g of call.gaps) if (g.track === track) addRange(gaps, g.startMs, g.endMs, 0);
        const label = track === "camera" ? copy.cameraGap : `${room[track]} · ${copy.gap}`;
        return gaps.length ? <div key={track}>{ranges(gaps, label)}</div> : null;
      })}
      {ranges(
        call.measures.filter((m) => m.kind === "mute").map((m) => [m.startMs, m.endMs]),
        copy.silence,
      )}
      {ranges(
        call.turns.filter((t) => !t.text),
        copy.noCaption,
      )}
      {ranges(call.playbackMatches ?? [], copy.playbackMatch)}
      {ranges(call.ranges.you, room.you)}
      {ranges(call.ranges.partner, room.partner)}
      {call.video && ranges(call.ranges.camera, copy.camera)}
    </details>
  );
}
