import { useState } from "react";
import { Transcript } from "../practice/Transcript";
import type { Answer } from "../practice/useAnswers";
import type { Preferences } from "../preferences";
import { Player } from "../ui/Player";
import { ReadAloud } from "../ui/ReadAloud";
import { StepTitle } from "../ui/StepTitle";
import { matchingChoice } from "./calls";
import { missingAnswer, testHandoff } from "./decisions";
import type { Attempt, Choice } from "./modes";

type Props = {
  entry: Attempt;
  answer: Answer;
  settings: Preferences;
  change: (patch: Partial<Answer>) => void;
  advance: (choice: Choice) => void;
  stop: () => void;
  redo?: () => void;
  busy: boolean;
};

function TestHandoff({ entry, answer, settings, advance, change, stop }: Props) {
  const [repeat, show] = useState(false);
  const { turn } = entry;
  const route = testHandoff(turn, answer);
  const branch = (turn.choices?.length ?? 0) > 1;
  const prompt = turn.partner?.words ?? turn.prompt;
  return (
    <main className="page drill-page">
      <span className="kicker">Test · {turn.label}</span>
      <StepTitle>
        {route === "missing"
          ? "Test incomplete"
          : route === "unclear"
            ? "Check this turn"
            : "Ready to continue?"}
      </StepTitle>
      {route === "waiting" && <p role="status">Checking the recording on this device…</p>}
      {route === "missing" && (
        <p>There isn’t a clear answer to check. You can review this turn when you stop.</p>
      )}
      {route === "unclear" && (
        <p>The simulation couldn’t identify one clear reply. This turn is unscored.</p>
      )}
      {branch && answer.take && answer.delivery && (
        <div>
          <p>Check the words from your recording before continuing.</p>
          <Transcript answer={answer} change={change} provider={false} />
        </div>
      )}
      {repeat && (
        <div className="caller-message">
          <p>{prompt}</p>
          <ReadAloud
            text={prompt}
            rate={settings.rate}
            voice={settings.voice}
            automatic={settings.narration}
          />
        </div>
      )}
      <div className="actions">
        {typeof route !== "string" && (
          <button type="button" className="primary" onClick={() => advance(route)}>
            {branch ? "Continue call" : route.label}
          </button>
        )}
        <button
          type="button"
          className="quiet"
          aria-expanded={repeat}
          onClick={() => show(!repeat)}
        >
          {repeat ? "Hide prompt" : turn.partner ? "Repeat question" : "Repeat prompt"}
        </button>
        <button type="button" className="quiet" onClick={stop}>
          Stop test
        </button>
      </div>
    </main>
  );
}

export function Handoff(props: Props) {
  const { entry, answer, settings, advance, change, redo, busy, stop } = props;
  if (entry.test) return <TestHandoff {...props} />;
  const { turn } = entry;
  const choices = turn.choices ?? [];
  const branch = choices.length > 1;
  const match =
    !missingAnswer(answer) &&
    settings.english &&
    settings.adaptive &&
    matchingChoice(choices, answer.text);
  return (
    <main className="page drill-page" inert={busy} aria-busy={busy}>
      <span className="kicker">Practice · {turn.label}</span>
      <StepTitle>{branch ? "What did you say?" : "Ready to continue?"}</StepTitle>
      {branch && <p>Choose the closest meaning to guide the simulated reply.</p>}
      {answer.take && <Player take={answer.take} />}
      {answer.pending && <p role="status">Checking the recording on this device…</p>}
      {answer.message && <p role="status">{answer.message}</p>}
      {(settings.english || !answer.take) && (
        <Transcript answer={answer} change={change} provider={false} />
      )}
      {match && (
        <p className="hint">
          “<bdi>{answer.text}</bdi>” could mean “{match.label}”. Check before continuing.
        </p>
      )}
      <div className="actions">
        {choices.map((choice) => (
          <button
            type="button"
            key={choice.label}
            className={!branch || choice === match ? "primary" : "secondary"}
            onClick={() => advance(choice)}
          >
            {choice.label}
          </button>
        ))}
      </div>
      <div className="chips">
        {redo && (
          <button type="button" className="quiet" onClick={redo}>
            Redo this turn
          </button>
        )}
        <button type="button" className="quiet" onClick={stop}>
          Review now
        </button>
      </div>
    </main>
  );
}
