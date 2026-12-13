import { useState } from "react";
import { Transcript } from "../practice/Transcript";
import type { Answer } from "../practice/useAnswers";
import type { Preferences } from "../preferences";
import { Player } from "../ui/Player";
import { ReadAloud } from "../ui/ReadAloud";
import { StepTitle } from "../ui/StepTitle";
import { testHandoff } from "./decisions";
import { type Attempt, type Choice, spokenPrompt } from "./modes";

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
  const prompt = spokenPrompt(turn);
  const status = {
    waiting: "Checking your recording…",
    missing: "Test incomplete",
    unclear: answer.take ? "Check your answer" : "Test incomplete",
  };
  return (
    <main className="page drill-page">
      <StepTitle>{typeof route === "string" ? status[route] : "Ready to continue?"}</StepTitle>
      {route === "missing" && <p>No clear answer came through. Stop the test to review it.</p>}
      {route === "unclear" && <p>The call needs a clear choice to continue.</p>}
      {branch && answer.take && answer.delivery && (
        <div className="transcript">
          <Transcript answer={answer} change={change} provider={false} />
        </div>
      )}
      {repeat && (
        <div className="drill-sheet glass">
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
  return (
    <main className="page drill-page" inert={busy} aria-busy={busy}>
      <StepTitle>{branch ? "Which answer is closest to yours?" : "Ready to continue?"}</StepTitle>
      {answer.take && <Player take={answer.take} />}
      {answer.pending && <p role="status">Checking your recording…</p>}
      {answer.message && <p role="status">{answer.message}</p>}
      {(settings.english || !answer.take) && (
        <div className="transcript">
          <Transcript answer={answer} change={change} provider={false} />
        </div>
      )}
      <div className={branch ? "actions drill-choices" : "actions"}>
        {choices.map((choice) => (
          <button
            type="button"
            key={choice.label}
            className={branch ? "secondary" : "primary"}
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
