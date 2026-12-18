import { Bookmark, ChevronDown, Play } from "lucide-react";
import { useRef, useState } from "react";
import type { Partner } from "../conversation/partners";
import type { Span } from "../desktop";
import { review } from "../i18n/review";
import { useI18n } from "../i18n/useI18n";
import { type Playback, Player } from "../ui/Player";
import { ReviewTiming } from "./DeliveryStats";
import { summarize } from "./feedback";
import { Transcript } from "./Transcript";
import type { Answer } from "./useAnswers";

type Props = {
  answer: Answer;
  change: (patch: Partial<Answer>) => void;
  exercise: string;
  language: Partner["language"];
  captions: boolean;
  editing: boolean;
  edit: (active: boolean) => void;
};

export function AnswerReview({
  answer,
  change,
  exercise,
  language,
  captions,
  editing,
  edit,
}: Props) {
  const { language: displayLanguage, format, timing } = useI18n();
  const copy = review[displayLanguage];
  const player = useRef<Playback>(null);
  const [expanded, toggle] = useState(false);
  const { delivery, take, text, bookmark } = answer;
  const english = language === "English" && (captions || !!text || !!answer.corrected);
  const ending = delivery?.ending;
  const movement = delivery?.pitchChange;
  const play = (span: Span) => player.current?.listen(span);
  const playMark = (at: number) => play({ startMs: at, endMs: at + 1200 });
  return (
    <>
      <Player ref={player} take={take} mark={(at) => change({ bookmark: at })} />
      {bookmark !== undefined && (
        <div className="actions">
          <button type="button" className="link" onClick={() => playMark(bookmark)}>
            <Bookmark />
            {copy.mark(format.duration(bookmark))}
          </button>
          <button type="button" className="quiet" onClick={() => change({ bookmark: undefined })}>
            {copy.unmark}
          </button>
        </div>
      )}
      {answer.pending && (
        <p className="analysis-status" role="status">
          {copy.transcribing}
        </p>
      )}
      {answer.message && <p role="status">{answer.message}</p>}
      {(english || editing) && (
        <Transcript answer={answer} change={change} editing={editing} edit={edit} />
      )}
      {(delivery || answer.segments.length > 0) && (
        <button
          type="button"
          aria-expanded={expanded}
          className="details-toggle"
          onClick={() => toggle(!expanded)}
        >
          <ChevronDown /> {copy.timing}
        </button>
      )}
      {expanded && (
        <section className="details">
          {delivery && (
            <>
              <ReviewTiming summary={summarize(exercise, language, answer)} />
              {movement && (
                <p>
                  <button type="button" className="link" onClick={() => play(movement)}>
                    <Play /> {copy.pitchAt(format.duration(movement.startMs))}
                  </button>{" "}
                  {Math.abs(movement.semitones) < 1
                    ? copy.pitchSame
                    : copy.pitchChange(
                        movement.semitones > 0,
                        format.decimal(Math.abs(movement.semitones)),
                      )}
                </p>
              )}
              {ending && (
                <p>
                  <button type="button" className="link" onClick={() => play(ending)}>
                    <Play />
                    {copy.endingAt(format.duration(ending.startMs))}
                  </button>{" "}
                  {ending.differenceDb === 0
                    ? copy.levelSame
                    : copy.levelChange(
                        ending.differenceDb > 0,
                        format.count(Math.abs(ending.differenceDb)),
                      )}
                </p>
              )}
              {delivery.gaps.length > 0 && (
                <>
                  <h3>{copy.gaps}</h3>
                  <div className="chips">
                    {delivery.gaps.map((gap) => (
                      <button
                        type="button"
                        key={gap.startMs}
                        className="secondary"
                        onClick={() => play(gap)}
                      >
                        <Play />
                        <bdi dir="ltr">{format.duration(gap.startMs)}</bdi> ·{" "}
                        {timing.seconds(gap.endMs - gap.startMs)}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
          {english && answer.segments.length > 0 && (
            <div className="chips">
              {answer.segments.map((s, i) => (
                <button
                  className="link"
                  type="button"
                  key={s.startMs}
                  onClick={() => play(s)}
                  title={s.text}
                >
                  <Play />
                  {copy.phrase(format.count(i + 1), format.duration(s.startMs))}
                </button>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}
