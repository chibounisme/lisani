import { Bookmark, ChevronDown, Play } from "lucide-react";
import { useRef, useState } from "react";
import type { Partner } from "../conversation/partners";
import type { Span } from "../desktop";
import { format } from "../i18n/format";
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
            Your moment at {format.duration(bookmark)}
          </button>
          <button type="button" className="quiet" onClick={() => change({ bookmark: undefined })}>
            Remove mark
          </button>
        </div>
      )}
      {answer.pending && (
        <p className="analysis-status" role="status">
          Transcribing…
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
          <ChevronDown /> Timing and delivery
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
                    <Play /> Pitch at {format.duration(movement.startMs)}
                  </button>{" "}
                  {Math.abs(movement.semitones) < 1
                    ? "Pitch stayed about the same."
                    : `Pitch ${movement.semitones > 0 ? "rose" : "fell"} about ${format.decimal(Math.abs(movement.semitones))} semitones.`}
                </p>
              )}
              {ending && (
                <p>
                  <button type="button" className="link" onClick={() => play(ending)}>
                    <Play />
                    Ending at {format.duration(ending.startMs)}
                  </button>{" "}
                  {ending.differenceDb === 0
                    ? "About the same level as earlier speech."
                    : `About ${format.count(Math.abs(ending.differenceDb))} dB ${ending.differenceDb > 0 ? "louder" : "quieter"} than earlier speech.`}
                </p>
              )}
              {delivery.gaps.length > 0 && (
                <>
                  <h3>Listen around a gap</h3>
                  <div className="chips">
                    {delivery.gaps.map((gap) => (
                      <button
                        type="button"
                        key={gap.startMs}
                        className="secondary"
                        onClick={() => play(gap)}
                      >
                        <Play />
                        {format.duration(gap.startMs)} ·{" "}
                        {format.decimal((gap.endMs - gap.startMs) / 1000)} s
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
                  Phrase {i + 1} · {format.duration(s.startMs)}
                </button>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}
