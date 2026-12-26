import { Bookmark, Play } from "lucide-react";
import type { RefObject } from "react";
import type { Partner } from "../conversation/partners";
import type { Span } from "../desktop";
import { review } from "../i18n/review";
import { useI18n } from "../i18n/useI18n";
import { Button } from "../ui/Button";
import { type Playback, Player } from "../ui/Player";
import { DeliveryMoments } from "./DeliveryMoments";
import { ReviewTiming } from "./DeliveryStats";
import { summarize } from "./feedback";
import { MomentReview } from "./MomentReview";
import { Transcript } from "./Transcript";
import type { Answer } from "./useAnswers";

type Props = {
  player: RefObject<Playback | null>;
  answer: Answer;
  change: (patch: Partial<Answer>) => void;
  exercise: string;
  language: Partner["language"];
  captions: boolean;
  editing: boolean;
  timing: boolean;
  edit: (active: boolean) => void;
};

export function AnswerReview({
  player,
  answer,
  change,
  exercise,
  language,
  captions,
  editing,
  timing,
  edit,
}: Props) {
  const { language: displayLanguage, format } = useI18n();
  const copy = review[displayLanguage];
  const { delivery, take, bookmark } = answer;
  const showTranscript = captions || !!answer.corrected;
  const play = (span: Span) => player.current?.listen(span);
  const playMark = (at: number) => play({ startMs: at, endMs: at + 1200 });
  return (
    <>
      <Player
        frames={answer.frames}
        ref={player}
        take={take}
        mark={(at) => change({ bookmark: at })}
      />
      {bookmark !== undefined && (
        <div className="actions">
          <Button variant="link" onClick={() => playMark(bookmark)}>
            <Bookmark />
            {copy.mark(format.duration(bookmark))}
          </Button>
          <Button variant="quiet" onClick={() => change({ bookmark: undefined })}>
            {copy.unmark}
          </Button>
        </div>
      )}
      {answer.pending && (
        <p className="analysis-status" role="status">
          {copy.transcribing}
        </p>
      )}
      {answer.message && <p role="status">{answer.message}</p>}
      {!timing && (showTranscript || editing) && (
        <Transcript answer={answer} change={change} editing={editing} edit={edit} />
      )}
      {!timing && !editing && (
        <MomentReview
          frames={answer.frames}
          moments={answer.moments}
          change={(moments) => change({ moments })}
          play={play}
        />
      )}
      {timing && !delivery && !answer.pending && !answer.message && <p>{copy.noTiming}</p>}
      {timing && (
        <section className="details">
          {delivery && (
            <>
              <ReviewTiming summary={summarize(exercise, language, answer)} />
              <DeliveryMoments delivery={delivery} play={play} />
            </>
          )}
        </section>
      )}
      {!editing && !timing && showTranscript && answer.segments.length > 0 && (
        <div className="chips">
          {answer.segments.map((s, i) => (
            <Button variant="link" key={s.startMs} onClick={() => play(s)} title={s.text}>
              <Play />
              {copy.phrase(format.count(i + 1), format.duration(s.startMs))}
            </Button>
          ))}
        </div>
      )}
    </>
  );
}
