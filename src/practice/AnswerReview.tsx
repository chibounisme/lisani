import { Bookmark, ChevronDown, Play } from "lucide-react";
import { useRef, useState } from "react";
import type { Span } from "../desktop";
import { format } from "../i18n/format";
import { Coach } from "../openai/Coach";
import { EnglishModel } from "../settings/EnglishModel";
import { type Playback, Player } from "../ui/Player";
import { type Comparison, DeliveryStats } from "./DeliveryStats";
import type { Exercise } from "./exercises";
import { hasNonLatinText, languageNotes, wordsPerMinute } from "./feedback";
import { ListeningCue } from "./ListeningCue";
import { Transcript } from "./Transcript";
import type { Answer } from "./useAnswers";

type Props = {
  answer: Answer;
  otherMark?: number;
  comparison?: Comparison;
  change: (patch: Partial<Answer>) => void;
  exercise: Pick<Exercise, "review" | "cue">;
  task?: string;
  showTranscript?: boolean;
  english: boolean;
  provider: boolean;
  followUp: boolean;
};

export function AnswerReview({
  answer,
  otherMark,
  comparison,
  change,
  exercise,
  task,
  showTranscript = true,
  english,
  provider,
  followUp,
}: Props) {
  const player = useRef<Playback>(null);
  const [expanded, toggle] = useState(false);
  const { delivery, take, text, bookmark } = answer;
  const wpm = delivery && take && english ? wordsPerMinute(text, take.durationMs) : null;
  const notes = english ? languageNotes(text) : [];
  const ending = delivery?.ending;
  const play = (span: Span) => player.current?.listen(span);
  const playMark = (at: number) => play({ startMs: at, endMs: at + 1200 });
  return (
    <>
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
      {delivery && <DeliveryStats delivery={delivery} pace={wpm} other={comparison} />}
      {showTranscript && (english || !take) && (
        <section className="transcript">
          <h3>
            {answer.source === "provider"
              ? "OpenAI transcript"
              : answer.source === "speaker"
                ? "Your wording"
                : take
                  ? "English transcript"
                  : "Your answer"}
          </h3>
          <Transcript answer={answer} change={change} provider={provider && english} />
          {provider && english && text && !hasNonLatinText(text) && (
            <Coach task={task ?? exercise.review} text={text} />
          )}
        </section>
      )}
      <ListeningCue
        answer={answer}
        exercise={exercise}
        followUp={followUp}
        note={notes[0]}
        play={play}
      />
      {(delivery || answer.segments.length > 0 || (english && text && !hasNonLatinText(text))) && (
        <button
          type="button"
          aria-expanded={expanded}
          className="details-toggle"
          onClick={() => toggle(!expanded)}
        >
          {expanded ? "Hide details" : "See details"} <ChevronDown />
        </button>
      )}
      {expanded && (
        <section className="details">
          {delivery && (
            <>
              <h3>Delivery</h3>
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
          {(english || !take) && (
            <>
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
                      Phrase {i + 1} · {format.duration(s.startMs)}
                    </button>
                  ))}
                </div>
              )}
              {english && text && !hasNonLatinText(text) && (
                <>
                  <h3>Wording and grammar</h3>
                  {notes.length === 0 ? (
                    <p>No specific edits to suggest. Which phrase would you keep?</p>
                  ) : (
                    notes.map((note) => (
                      <div key={note.evidence} className="note">
                        <strong>
                          {note.focus} · “<bdi>{note.evidence}</bdi>”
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
