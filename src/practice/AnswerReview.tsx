import { Bookmark, ChevronDown, Play } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import type { Span } from "../desktop";
import { format } from "../i18n/format";
import { Coach } from "../openai/Coach";
import { EnglishModel } from "../settings/EnglishModel";
import { type Playback, Player } from "../ui/Player";
import { type Comparison, DeliveryStats } from "./DeliveryStats";
import type { Exercise } from "./exercises";
import { hasNonLatinText, longestGap, wordsPerMinute } from "./feedback";
import { Transcript } from "./Transcript";
import type { Answer } from "./useAnswers";

type Props = {
  answer: Answer;
  children?: ReactNode;
  otherMark?: number;
  comparison?: Comparison;
  change: (patch: Partial<Answer>) => void;
  exercise: Pick<Exercise, "review"> & { id?: string };
  task?: string;
  showTranscript?: boolean;
  foldTranscript?: boolean;
  english: boolean;
  provider: boolean;
  followUp: boolean;
  onPlayback?: (playing: boolean) => void;
};

export function AnswerReview({
  answer,
  children,
  otherMark,
  comparison,
  change,
  exercise,
  task,
  showTranscript = true,
  foldTranscript = false,
  english,
  provider,
  followUp,
  onPlayback,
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
  const opening = exercise.id && exercise.id !== "personal" && !followUp;
  const play = (span: Span) => player.current?.listen(span);
  const playMark = (at: number) => play({ startMs: at, endMs: at + 1200 });
  return (
    <>
      {take && (
        <Player
          ref={player}
          take={take}
          onPlayback={onPlayback}
          mark={(at) => change({ bookmark: at })}
        />
      )}
      {opening && delivery && <p className="reflection">{exercise.review}</p>}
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
      {take &&
        otherMark !== undefined &&
        otherMark !== bookmark &&
        (otherMark < take.durationMs ? (
          <button type="button" className="link" onClick={() => playMark(otherMark)}>
            <Play /> Play at the other take’s mark · {format.duration(otherMark)}
          </button>
        ) : (
          <p className="hint">
            This take ends before the other mark at {format.duration(otherMark)}.
          </p>
        ))}
      {answer.pending && (
        <p className="analysis-status" role="status">
          {delivery ? "Transcribing on this device…" : "Checking the recording on this device…"}
        </p>
      )}
      {answer.message && <p role="status">{answer.message}</p>}
      {answer.missingModelAt !== undefined && !answer.source && <EnglishModel compact />}
      {showTranscript && (english || !take || !!text) && (
        <Transcript
          key={take?.id}
          answer={answer}
          change={change}
          provider={provider && english}
          review={foldTranscript ? "folded" : "expanded"}
        />
      )}
      <div className="review-tools">
        {provider &&
          task &&
          english &&
          !answer.pending &&
          text.trim() &&
          !hasNonLatinText(text) &&
          (!take || delivery) && (
            <Coach
              key={JSON.stringify([take?.id, answer.source, task, text])}
              text={text}
              task={task}
              play={play}
              timing={timing}
            />
          )}
        {children}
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
              {!followUp && !opening && <p>{exercise.review}</p>}
              <DeliveryStats delivery={delivery} pace={wpm} other={comparison} />
              <p className="hint">
                Estimated from this take. Gaps last at least 0.4 seconds between speech.{" "}
                {wpm !== null && "Pace uses the transcript and includes thinking time. "}
                {delivery.pitchHz && "Pitch covers the middle 80% of voiced estimates."}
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
