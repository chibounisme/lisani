import { useState } from "react";
import { audio, explain } from "../desktop";
import { format } from "../i18n/format";
import { AnswerReview } from "../practice/AnswerReview";
import type { Answer } from "../practice/useAnswers";
import type { Preferences } from "../preferences";
import { ReadAloud, stopSpeaking } from "../ui/ReadAloud";
import { StepTitle } from "../ui/StepTitle";
import { missingAnswer } from "./decisions";
import { Listener, Shuffle } from "./Listener";
import type { Attempt } from "./modes";
import { ReadingResult } from "./ReadAlong";

type Props = {
  settings: Preferences;
  entries: Attempt[];
  answers: Answer[];
  index: number;
  labels: string[];
  select: (index: number) => void;
  change: (patch: Partial<Answer>) => void;
  save: (patch: Partial<Attempt>) => void;
  resume?: { label: string; run: () => void };
  retry?: () => void;
  startTest?: () => void;
  finish: () => void;
};

export function DrillReview({
  settings,
  entries,
  answers,
  index,
  labels,
  select,
  change,
  save,
  resume,
  retry,
  startTest,
  finish,
}: Props) {
  const [dialog, show] = useState<"listener" | "shuffle" | null>(null);
  const [error, report] = useState("");
  const [preparing, prepare] = useState(false);
  const answer = answers[index];
  const entry = entries[index];
  if (!answer || !entry) return null;
  const { turn, selection, listener } = entry;
  const previous = entries.findLastIndex(
    (e, i) => i < index && e.turn.line === turn.line && !!answers[i]?.take,
  );
  const reply = !entry.incomplete && selection && "reply" in selection && selection.reply;
  const unverified = entry.test && missingAnswer(answer);
  const other = entries.findLastIndex((candidate, i) => i !== index && candidate.turn === turn);
  const marked = answers[other]?.bookmark;
  const pair = entries.findLastIndex(
    (item, i) =>
      item.turn.line === turn.line &&
      !!item.turn.emphasis &&
      item.turn.emphasis !== turn.emphasis &&
      !!answers[i]?.take,
  );
  const pairedTake = answers[pair]?.take;
  const pairedTarget = entries[pair]?.turn.emphasis;
  const shuffle = turn.emphasis && answer.take && pairedTake && pairedTarget;
  const close = () => show(null);
  async function check(action: "listener" | "shuffle") {
    if (preparing) return;
    prepare(true);
    stopSpeaking();
    try {
      await audio.stop();
      if (!document.querySelector("dialog[open]")) show(action);
    } catch (error) {
      report(explain(error));
    } finally {
      prepare(false);
    }
  }
  const listenerTools = (
    <div className="chips" inert={preparing}>
      <button type="button" className="quiet" onClick={() => check("listener")}>
        Check with a listener
      </button>
      {shuffle && (
        <button type="button" className="secondary" onClick={() => check("shuffle")}>
          Shuffle recordings
        </button>
      )}
    </div>
  );
  return (
    <main className="page review drill-review">
      <StepTitle>{answer.take ? "Listen back" : "Review"}</StepTitle>
      {labels.length > 1 && (
        <fieldset className="tabs" aria-label="Choose a turn">
          {labels.map((label, i) => (
            <button key={label} type="button" aria-pressed={i === index} onClick={() => select(i)}>
              {label}
            </button>
          ))}
        </fieldset>
      )}
      {entry.incomplete && <p role="status">Test incomplete.</p>}
      {reply && (
        <section className="caller-message drill-sheet glass">
          <h2>
            {turn.partner?.name}
            <span>Simulated reply</span>
          </h2>
          <p className="quotation">{reply}</p>
          <ReadAloud
            text={reply}
            rate={settings.rate}
            voice={settings.voice}
            automatic={settings.narration}
          />
        </section>
      )}
      <ReadingResult entry={entry} answer={answer} previous={answers[previous]} />
      {!unverified || answer.take ? (
        <AnswerReview
          answer={answer}
          showTranscript={!unverified}
          foldTranscript={
            !!turn.line && !!answer.take && !answer.source && !!answer.segments.length
          }
          exercise={turn}
          english={settings.english}
          provider={settings.provider && !turn.private}
          task={
            turn.private || unverified
              ? undefined
              : [turn.prompt, turn.partner?.words, turn.reference].filter(Boolean).join(" ")
          }
          followUp={false}
          change={change}
          otherMark={marked}
        >
          {listenerTools}
        </AnswerReview>
      ) : (
        listenerTools
      )}
      <div className="drill-result">
        {listener && (
          <p>
            Listener’s answer · <bdi>{listener}</bdi>
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {(!turn.line || turn.emphasis || listener) && (
          <details key={listener} open={!!listener || !!turn.shortfall}>
            <summary>{turn.source ? "Reveal original message" : "Check against the task"}</summary>
            {turn.partner && <p>{turn.partner.words}</p>}
            <p>{turn.reference}</p>
            {turn.map && listener && listener !== "Unclear" && (
              <p>
                {listener === turn.map.shops[turn.map.door]
                  ? "The listener chose the marked door."
                  : "The listener chose the other door."}
              </p>
            )}
          </details>
        )}
        {turn.line && answer.bookmark !== undefined && (
          <label className="field">
            Your note at {format.duration(answer.bookmark)} · This session only
            <select value={entry.note ?? ""} onChange={(e) => save({ note: e.target.value })}>
              <option value="">No note</option>
              <option>I took a breath here</option>
              <option>This felt comfortable</option>
              <option>This felt rushed</option>
            </select>
          </label>
        )}
      </div>
      <div className="actions review-actions" inert={preparing}>
        {resume && (
          <button type="button" className="secondary" onClick={resume.run}>
            {resume.label}
          </button>
        )}
        {retry && (
          <button type="button" className="secondary" onClick={retry}>
            {entry.test ? "Practise this turn" : "Retry this turn"}
          </button>
        )}
        {startTest && (
          <button type="button" className="secondary" onClick={startTest}>
            Try a test
          </button>
        )}
        <button type="button" className="primary" onClick={finish}>
          Finish
        </button>
      </div>
      {dialog === "listener" && (
        <Listener
          turn={turn}
          take={answer.take}
          close={close}
          heard={(value) => {
            save({ listener: value });
            close();
          }}
        />
      )}
      {dialog === "shuffle" && turn.emphasis && answer.take && pairedTake && pairedTarget && (
        <Shuffle
          first={{ take: answer.take, target: turn.emphasis }}
          second={{ take: pairedTake, target: pairedTarget }}
          close={close}
        />
      )}
    </main>
  );
}
