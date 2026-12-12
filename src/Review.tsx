import { Bookmark, ChevronDown, Headphones, Play, RotateCcw } from "lucide-react";
import { useRef, useState } from "react";
import type { Answer } from "./answers";
import { duration, type Span } from "./desktop";
import type { Exercise } from "./exercises";
import { languageNotes, wordsPerMinute } from "./feedback";
import { type Playback, Player } from "./ui/Player";
import { Transcript } from "./ui/Transcript";

type Props = {
  answer: Answer;
  change: (patch: Partial<Answer>) => void;
  exercise: Exercise;
  english: boolean;
  followUp: boolean;
};

export function AnswerReview({ answer, change, exercise, english, followUp }: Props) {
  const player = useRef<Playback>(null);
  const [expanded, toggle] = useState(false);
  const [dismissed, dismiss] = useState(false);
  const { delivery, take, text, bookmark } = answer;
  const wpm = delivery && take && english ? wordsPerMinute(text, take.durationMs) : null;
  const notes = english ? languageNotes(text) : [];
  const ending = delivery?.ending;
  const focus = followUp
    ? "Could your listener tell how your reply answered their question?"
    : exercise.review;
  const play = (span: Span) => player.current?.listen(span);
  const lowEnding = ending && ending.differenceDb <= -6;
  return (
    <>
      {take && <Player ref={player} take={take} mark={(at) => change({ bookmark: at })} />}
      {bookmark !== undefined && (
        <div className="bar">
          <button
            type="button"
            className="link"
            onClick={() => play({ startMs: bookmark, endMs: bookmark + 1200 })}
          >
            <Bookmark />
            Your moment at {duration(bookmark)}
          </button>
          <button type="button" className="quiet" onClick={() => change({ bookmark: undefined })}>
            Remove mark
          </button>
        </div>
      )}
      {answer.pending && <p role="status">Checking the recording on this Mac…</p>}
      {answer.message && <p role="status">{answer.message}</p>}
      {!dismissed && (
        <div className="listening">
          <span className="kicker">
            <Headphones />
            One thing to listen for
          </span>
          <h2>{lowEnding ? "Can you hear the last words clearly?" : focus}</h2>
          {lowEnding ? (
            <>
              <p>
                The last part of your voice was about {Math.abs(ending.differenceDb)} dB quieter
                than the earlier speech. A change in mic distance can also cause this.
              </p>
              <button type="button" className="link" onClick={() => play(ending)}>
                Replay the ending
              </button>
            </>
          ) : (
            <p>
              {followUp
                ? "Try leading with the part they asked about, then add the detail they need."
                : exercise.cue}
            </p>
          )}
          <button type="button" className="quiet" onClick={() => dismiss(true)}>
            Dismiss
          </button>
        </div>
      )}
      <button
        type="button"
        aria-expanded={expanded}
        className="details-toggle"
        onClick={() => toggle(!expanded)}
      >
        {expanded ? "Hide details" : "See details"} <ChevronDown />
      </button>
      {expanded && (
        <section className="details">
          {delivery && (
            <>
              <h3>Delivery</h3>
              <dl className="stats">
                <div>
                  <dt>Speech</dt>
                  <dd>{(delivery.speechMs / 1000).toFixed(1)} s</dd>
                </div>
                <div>
                  <dt>Internal gaps</dt>
                  <dd>{delivery.gaps.length}</dd>
                </div>
                {wpm !== null && (
                  <div>
                    <dt>Overall pace</dt>
                    <dd>{wpm} wpm</dd>
                  </div>
                )}
                {delivery.pitchHz && (
                  <div>
                    <dt>Pitch range</dt>
                    <dd>{delivery.pitchHz.join(" to ")} Hz</dd>
                  </div>
                )}
              </dl>
              <p className="hint">
                Estimated from this take. Gaps last at least 0.4 seconds between speech.{" "}
                {wpm !== null && "Pace uses the transcript and includes thinking time. "}
                {delivery.pitchHz && "Pitch covers the middle 80% of voiced estimates."}
              </p>
              {ending && (
                <p>
                  <button type="button" className="link" onClick={() => play(ending)}>
                    <Play />
                    Ending at {duration(ending.startMs)}
                  </button>{" "}
                  {ending.differenceDb === 0
                    ? "About the same level as earlier speech."
                    : `About ${Math.abs(ending.differenceDb)} dB ${ending.differenceDb > 0 ? "louder" : "quieter"} than earlier speech.`}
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
                        {duration(gap.startMs)} · {((gap.endMs - gap.startMs) / 1000).toFixed(1)} s
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
          {english && (
            <>
              <h3>
                {answer.corrected ? "Your wording" : take ? "English transcript" : "Your answer"}
              </h3>
              <Transcript answer={answer} change={change} />
              {answer.segments.length > 0 && (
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
                      Phrase {i + 1} · {duration(s.startMs)}
                    </button>
                  ))}
                </div>
              )}
              {text && (
                <>
                  <h3>Wording and grammar</h3>
                  {notes.length === 0 ? (
                    <p>No specific edits to suggest. Which phrase would you keep?</p>
                  ) : (
                    notes.map((note) => (
                      <div key={note.evidence} className="note">
                        <strong>
                          {note.focus} · “{note.evidence}”
                        </strong>
                        <p>{note.suggestion}</p>
                      </div>
                    ))
                  )}
                  <p className="hint">
                    These are optional edits for spoken English. Check what the transcript heard.
                  </p>
                </>
              )}
            </>
          )}
        </section>
      )}
    </>
  );
}

export function Review({
  answers,
  index,
  select,
  exercise,
  english,
  change,
  onRetry,
  onFinish,
}: {
  answers: Answer[];
  index: number;
  select: (index: number) => void;
  exercise: Exercise;
  english: boolean;
  change: (patch: Partial<Answer>) => void;
  onRetry: () => void;
  onFinish: () => void;
}) {
  const answer = answers[index];
  if (!answer) return null;
  return (
    <main className="review page">
      <h1>Listen back</h1>
      <fieldset className="tabs" aria-label="Compare your answers">
        {answers.map((item, i) => (
          <button
            type="button"
            key={item.take?.id ?? `typed-${Math.floor(i / 2)}-${i % 2}`}
            aria-pressed={i === index}
            onClick={() => select(i)}
          >
            {answers.length > 2 && `Take ${Math.floor(i / 2) + 1} · `}
            {i % 2 === 0 ? "Answer" : "Follow-up"}
          </button>
        ))}
      </fieldset>
      <AnswerReview
        key={index}
        answer={answer}
        exercise={exercise}
        english={english}
        change={change}
        followUp={index % 2 === 1}
      />
      <div className="actions review-actions">
        {answers.length < 4 && (
          <button type="button" className="secondary" onClick={onRetry}>
            <RotateCcw />
            Try again
          </button>
        )}
        <button type="button" className="primary" onClick={onFinish}>
          Finish
        </button>
      </div>
    </main>
  );
}
