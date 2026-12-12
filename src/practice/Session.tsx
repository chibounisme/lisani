import { ArrowUpRight, Check, Lightbulb, Pencil, X } from "lucide-react";
import { useEffect, useState } from "react";
import { audio, explain, type Take } from "../desktop";
import { defaults, type Preferences } from "../preferences";
import { Dialog } from "../ui/Dialog";
import { Player } from "../ui/Player";
import { ReadAloud, stopSpeaking } from "../ui/ReadAloud";
import { Recorder } from "../ui/Recorder";
import type { Exercise } from "./exercises";
import { questionFor } from "./feedback";
import { Review } from "./Review";
import { Transcript } from "./Transcript";
import { useAnswers } from "./useAnswers";

type Step = "answer" | "follow" | "review" | "finish";

type SessionProps = { exercise: Exercise; onExit: () => void; settings?: Preferences };

export function Session({ exercise, onExit, settings = defaults }: SessionProps) {
  const { answers, add, change, undo } = useAnswers(settings.english);
  const [step, setStep] = useState<Step>("answer");
  const [active, setActive] = useState(false);
  const [prepared, prepare] = useState(!settings.adaptive || !settings.english);
  const [selection, select] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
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
        setConfirm(true);
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [active]);

  async function discard() {
    try {
      await audio.clear();
      onExit();
    } catch (e) {
      setError(explain(e));
    }
  }
  function complete(take: Take | null) {
    add(take, typed?.trim());
    setTyped(null);
    showTip(false);
    if (first) {
      setStep("follow");
    } else {
      select(answers.length - 1);
      setStep("review");
    }
  }
  async function redo() {
    try {
      await undo();
      setStep("answer");
    } catch (error) {
      setError(explain(error));
    }
  }
  function end() {
    stopSpeaking();
    if (first && !answers.length && !typed) void discard();
    else setConfirm(true);
  }

  return (
    <div className="session">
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
          <h1>{waiting ? "Listening back to your answer…" : question.text}</h1>
          {!waiting && (
            <div className="chips prompt-tools" inert={active}>
              <ReadAloud
                key={question.text}
                text={question.text}
                automatic={settings.narration}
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
            <section className="previous" inert={active}>
              {previous.take && <Player take={previous.take} />}
              {previous.message && <p role="status">{previous.message}</p>}
              {!waiting && question.evidence && (
                <p className="hint">You said “{question.evidence}”</p>
              )}
              <div className="chips">
                {settings.english && (
                  <Transcript
                    compact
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
          {!waiting && (
            <Recorder key={step} device={settings.device} onActive={setActive} onTake={complete} />
          )}
          {!waiting && (
            <button type="button" inert={active} className="quiet" onClick={() => setTyped("")}>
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
          onRetry={() => {
            prepare(!settings.adaptive || !settings.english);
            setStep("answer");
          }}
          onFinish={() => setStep("finish")}
        />
      )}
      {step === "finish" && (
        <main className="focus">
          <span className="kicker">Beyond this session</span>
          <h1>{exercise.realWorld}</h1>
          <p>Closing this session discards the recordings and transcripts.</p>
          <div className="actions">
            <button type="button" className="secondary" onClick={() => setStep("review")}>
              Back to review
            </button>
            <button type="button" className="primary" onClick={discard}>
              <Check />
              Done
            </button>
          </div>
        </main>
      )}
      {typed !== null && (
        <Dialog title="Practise without recording" onClose={() => setTyped(null)}>
          <p>Say your answer aloud. The microphone stays off.</p>
          <label className="field">
            What you said (optional)
            <textarea
              rows={4}
              maxLength={4000}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
          </label>
          <div className="actions">
            <button type="button" className="secondary" onClick={() => setTyped(null)}>
              Cancel
            </button>
            <button type="button" className="primary" onClick={() => complete(null)}>
              Continue
              <ArrowUpRight />
            </button>
          </div>
        </Dialog>
      )}
      {confirm && (
        <Dialog title="End this practice?" onClose={() => setConfirm(false)}>
          <p>Unsaved recordings and text will be discarded.</p>
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <button type="button" className="secondary" onClick={() => setConfirm(false)}>
              Continue
            </button>
            <button type="button" className="primary danger" onClick={discard}>
              Discard session
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
