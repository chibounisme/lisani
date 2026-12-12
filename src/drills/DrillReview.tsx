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
import { seatCount } from "./numbers";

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
  const answer = answers[index];
  const entry = entries[index];
  if (!answer || !entry) return null;
  const { turn, selection, listener } = entry;
  const reply = !entry.incomplete && selection && "reply" in selection && selection.reply;
  const unverified = entry.test && missingAnswer(answer);
  const count =
    turn.shortfall !== undefined && settings.english && !answer.pending && !missingAnswer(answer)
      ? seatCount(answer.text)
      : undefined;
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
  const summary = entry.incomplete ? "Test incomplete" : entry.test ? "Test" : "Practice";
  const close = () => show(null);
  async function check(action: "listener" | "shuffle") {
    stopSpeaking();
    try {
      await audio.stop();
      show(action);
    } catch (error) {
      report(explain(error));
    }
  }
  return (
    <main className="page review drill-review">
      <StepTitle>Listen back</StepTitle>
      <fieldset className="tabs" aria-label="Choose a turn">
        {labels.map((label, i) => (
          <button key={label} type="button" aria-pressed={i === index} onClick={() => select(i)}>
            {label}
          </button>
        ))}
      </fieldset>
      <div className="drill-result">
        <span className="kicker">
          {summary} · {turn.label}
        </span>
        {turn.partner && <p>{turn.partner.words}</p>}
        {reply && (
          <>
            <h2>{turn.partner?.name} · Simulated reply</h2>
            <p className="quotation">{reply}</p>
            <ReadAloud
              text={reply}
              rate={settings.rate}
              voice={settings.voice}
              automatic={settings.narration}
            />
          </>
        )}
        {entry.incomplete && (
          <p>At least one turn is missing or couldn’t be checked. You can still practise a turn.</p>
        )}

        {listener ? (
          <p>
            Listener’s answer · <bdi>{listener}</bdi>
          </p>
        ) : (
          <p className="hint">Independent listener · Not checked</p>
        )}
        <div className="chips">
          <button type="button" className="link" onClick={() => check("listener")}>
            Check with a listener
          </button>
          {shuffle && (
            <button type="button" className="link" onClick={() => check("shuffle")}>
              Shuffle recordings
            </button>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        <details key={listener} open={!!listener || !!turn.shortfall}>
          <summary>{turn.source ? "Reveal original message" : "Check against the task"}</summary>
          <p>{turn.reference}</p>
          {count !== undefined && (
            <p>
              “<bdi>{answer.text}</bdi>”{" "}
              {count === turn.shortfall
                ? "matches the seat shortage."
                : "gives a different number. Check the wording and the two counts."}
            </p>
          )}
          {turn.map && listener && listener !== "Unclear" && (
            <p>
              {listener === turn.map.shops[turn.map.door]
                ? "The listener chose the marked door."
                : "The listener chose the other door. Try a different landmark."}
            </p>
          )}
        </details>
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
      {(!unverified || answer.take) && (
        <AnswerReview
          answer={answer}
          showTranscript={!unverified}
          exercise={turn}
          english={settings.english}
          provider={settings.provider && !turn.private}
          task={
            turn.private
              ? undefined
              : [turn.prompt, turn.partner?.words, turn.reference].filter(Boolean).join(" ")
          }
          followUp={false}
          change={change}
          otherMark={marked}
        />
      )}
      {!startTest && !entries.some((item) => item.test) && (
        <p className="hint">Finish this session, then choose Test for a new attempt.</p>
      )}
      <div className="actions review-actions">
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
