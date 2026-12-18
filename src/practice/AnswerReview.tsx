import { Bookmark, ChevronDown, Play } from "lucide-react";
import { useRef, useState } from "react";
import type { Span } from "../desktop";
import { format } from "../i18n/format";
import { Coach } from "../openai/Coach";
import { type Playback, Player } from "../ui/Player";
import { DeliveryStats } from "./DeliveryStats";
import { hasNonLatinText, longestGap, wordsPerMinute } from "./feedback";
import { Transcript } from "./Transcript";
import type { Answer } from "./useAnswers";

type Props = {
  answer: Answer;
  change: (patch: Partial<Answer>) => void;
  goal?: string;
  task: string;
  english: boolean;
  provider: boolean;
  editing: boolean;
  edit: (active: boolean) => void;
};

export function AnswerReview({
  answer,
  change,
  goal,
  task,
  english,
  provider,
  editing,
  edit,
}: Props) {
  const player = useRef<Playback>(null);
  const [expanded, toggle] = useState(false);
  const { delivery, take, text, bookmark } = answer;
  const wpm = delivery && take && english ? wordsPerMinute(text, take.durationMs) : null;
  const timing =
    take && delivery
      ? {
          takeId: take.id,
          durationMs: take.durationMs,
          speechMs: delivery.speechMs,
          gap: longestGap(delivery.gaps),
        }
      : undefined;
  const ending = delivery?.ending;
  const play = (span: Span) => player.current?.listen(span);
  const playMark = (at: number) => play({ startMs: at, endMs: at + 1200 });
  return (
    <>
      {goal && (
        <p className="reflection">
          Your goal · <bdi>{goal}</bdi>
        </p>
      )}
      {take && <Player ref={player} take={take} mark={(at) => change({ bookmark: at })} />}
      {bookmark !== undefined && (
        <div className="bar">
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
      {(english || !take || !!text || editing) && (
        <Transcript
          key={take?.id}
          answer={answer}
          change={change}
          provider={provider && english}
          editing={editing}
          edit={edit}
        />
      )}
      <div className="review-tools">
        {provider &&
          english &&
          !answer.pending &&
          text.trim() &&
          !hasNonLatinText(text) &&
          (!take || delivery) && (
            <div className={editing ? "hidden" : "contents"}>
              <Coach
                key={JSON.stringify([take?.id, answer.source, task, text])}
                text={text}
                task={task}
                play={play}
                timing={timing}
              />
            </div>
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
      </div>
      {expanded && (
        <section className="details">
          {delivery && (
            <>
              <DeliveryStats delivery={delivery} pace={wpm} />
              <p className="hint">
                Estimated from this take. Gaps last at least 0.4 seconds between speech.{" "}
                {wpm !== null &&
                  "Pace is estimated from the transcript and includes thinking time. "}
              </p>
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
          {(english || !take) && answer.segments.length > 0 && (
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
