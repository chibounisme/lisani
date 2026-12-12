import { Lightbulb, Pencil, X } from "lucide-react";
import { useEffect, useState } from "react";
import { audio, explain, type Take } from "../desktop";
import { defaults, type Preferences } from "../preferences";
import { Finish } from "../progress/Finish";
import { useMenu } from "../shell/useMenu";
import { Dialog } from "../ui/Dialog";
import { Player } from "../ui/Player";
import { ReadAloud, stopSpeaking } from "../ui/ReadAloud";
import { Recorder } from "../ui/Recorder";
import { StepTitle } from "../ui/StepTitle";
import type { Exercise } from "./exercises";
import { questionFor } from "./feedback";
import { Review } from "./Review";
import { Transcript } from "./Transcript";
import { TypedAnswer } from "./TypedAnswer";
import { useAnswers } from "./useAnswers";

type Step = "answer" | "follow" | "review" | "finish";

type SessionProps = { exercise: Exercise; onExit: () => void; settings?: Preferences };

export function Session({ exercise, onExit, settings = defaults }: SessionProps) {
  const { answers, add, change, undo } = useAnswers(settings.english);
  const [step, setStep] = useState<Step>("answer");
  const [active, setActive] = useState(false);
  const [prepared, prepare] = useState(!settings.adaptive || !settings.english);
  const [selection, select] = useState(0);
  const [confirm, setConfirm] = useState<"quit" | "end" | null>(null);
  const [typing, setTyping] = useState(false);
  const [redoing, setRedoing] = useState(false);
  const [tip, showTip] = useState(false);
  const [error, setError] = useState("");
  const previous = answers.at(-1);
  const first = step === "answer";
  const adaptive = !prepared && !first;
  const waiting = Boolean(adaptive && previous?.pending);
  const question = first
    ? { text: exercise.prompt }
    : questionFor(exercise, adaptive ? (previous?.text ?? "") : "", settings.challenge);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !active && !document.querySelector("dialog[open]"))
        setConfirm("end");
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [active]);

  useMenu((action) => {
    if (action !== "quit") return;
    if (active) {
      setError("Finish the current step before quitting.");
      return;
    }
    stopSpeaking();
    setConfirm("quit");
  });
  async function discard() {
    try {
      await audio.clear(confirm === "quit");
      onExit();
    } catch (e) {
      setError(explain(e));
    }
  }
  function complete(take: Take | null, text?: string) {
    setError("");
    add(take, text);
    setTyping(false);
    showTip(false);
    if (first) {
      setStep("follow");
    } else {
      select(answers.length - 1);
      setStep("review");
    }
  }
  async function redo() {
    stopSpeaking();
    setRedoing(true);
    try {
      await undo();
      setStep("answer");
    } catch (error) {
      setError(explain(error));
    } finally {
      setRedoing(false);
    }
  }
  function end() {
    stopSpeaking();
    if (first && !answers.length && !typing) void discard();
    else setConfirm("end");
  }

  return (
    <div className="session" key={step}>
      <header className="toolbar" data-tauri-drag-region="">
        <span>{exercise.title}</span>
        <button
          type="button"
          className="icon"
          title={active ? "Finish recording first" : "End practice"}
          aria-label="End practice"
          disabled={active}
          onClick={end}
        >
          <X />
        </button>
      </header>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {(first || step === "follow") && (
        <main className="focus">
          <span className="kicker">
            {first
              ? `Your answer · ${exercise.skill}`
              : waiting
                ? "Microphone off"
                : question.evidence
                  ? "Follow-up · Based on your answer"
                  : "Prepared follow-up"}
          </span>
          <StepTitle>{waiting ? "Listening back to your answer…" : question.text}</StepTitle>
          {!waiting && (
            <div className="chips prompt-tools" inert={active || redoing}>
              <ReadAloud
                key={question.text}
                text={question.text}
                automatic={settings.narration && !redoing}
                rate={settings.rate}
              />
              {first && (
                <button
                  className="quiet"
                  type="button"
                  onClick={() => showTip(!tip)}
                  aria-expanded={tip}
                >
                  <Lightbulb /> {tip ? "Hide cue" : "Give me a cue"}
                </button>
              )}
            </div>
          )}
          {tip && first && <p className="cue">{exercise.cue}</p>}
          {!first && previous && (
            <section className="previous" inert={active || redoing}>
              {previous.take && <Player take={previous.take} />}
              {previous.message && <p role="status">{previous.message}</p>}
              {!waiting && question.evidence && (
                <p className="hint">You said “{question.evidence}”</p>
              )}
              <div className="chips">
                {settings.english && (
                  <Transcript
                    compact
                    provider={settings.provider}
                    answer={previous}
                    change={(patch) => change(answers.length - 1, patch)}
                  />
                )}
                {settings.adaptive &&
                  settings.english &&
                  (waiting || question.evidence || prepared) && (
                    <button type="button" className="link" onClick={() => prepare(!prepared)}>
                      {prepared ? "Use my answer" : "Use a prepared question"}
                    </button>
                  )}
                <button type="button" className="quiet" onClick={redo}>
                  Redo answer
                </button>
              </div>
            </section>
          )}
          {!waiting && !redoing && (
            <Recorder device={settings.device} onActive={setActive} onTake={complete} />
          )}
          {!waiting && (
            <button
              type="button"
              inert={active || redoing}
              className="quiet"
              onClick={() => setTyping(true)}
            >
              <Pencil />
              Continue without recording
            </button>
          )}
        </main>
      )}
      {step === "review" && (
        <Review
          answers={answers}
          exercise={exercise}
          index={selection}
          select={select}
          change={(patch) => change(selection, patch)}
          english={settings.english}
          provider={settings.provider}
          onRetry={() => {
            prepare(!settings.adaptive || !settings.english);
            setStep("answer");
          }}
          onFinish={() => setStep("finish")}
        />
      )}
      {step === "finish" && (
        <Finish
          answers={answers}
          initial={selection}
          exercise={exercise}
          summaryByDefault={settings.history}
          onBusy={setActive}
          goBack={() => setStep("review")}
          close={discard}
        />
      )}
      {typing && (
        <TypedAnswer close={() => setTyping(false)} submit={(text) => complete(null, text)} />
      )}
      {confirm && (
        <Dialog
          title={confirm === "quit" ? "Quit Lisani?" : "End this practice?"}
          onClose={() => setConfirm(null)}
        >
          <p>Unsaved recordings and text will be discarded.</p>
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <button type="button" className="secondary" onClick={() => setConfirm(null)}>
              Continue
            </button>
            <button type="button" className="primary danger" onClick={discard}>
              {confirm === "quit" ? "Discard and quit" : "Discard session"}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
