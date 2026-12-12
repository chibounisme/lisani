import { Lightbulb, Pencil } from "lucide-react";
import { useState } from "react";
import { audio, explain, type Take } from "../desktop";
import { skills } from "../i18n/messages";
import type { Preferences } from "../preferences";
import { Finish } from "../progress/Finish";
import { Player } from "../ui/Player";
import { ReadAloud, stopSpeaking } from "../ui/ReadAloud";
import { Recorder } from "../ui/Recorder";
import { StepTitle } from "../ui/StepTitle";
import type { Exercise } from "./exercises";
import { type Question, questionFor } from "./followUp";
import { PracticeBar } from "./PracticeBar";
import { Review } from "./Review";
import { Transcript } from "./Transcript";
import { TypedAnswer } from "./TypedAnswer";
import { useAnswers } from "./useAnswers";

type Step = "answer" | "follow" | "review" | "finish";

type SessionProps = { exercise: Exercise; onExit: () => void; settings: Preferences };

export function Session({ exercise, onExit, settings }: SessionProps) {
  const { answers, add, change, undo, checkInput } = useAnswers(settings.english);
  const [step, setStep] = useState<Step>("answer");
  const [reply, setReply] = useState<{ question: Question; mode: "record" | "type" }>();
  const [device, setDevice] = useState(settings.device);
  const [prepared, prepare] = useState(!settings.adaptive || !settings.english);
  const [selection, select] = useState(0);
  const [busy, setBusy] = useState(false);
  const [tip, showTip] = useState(false);
  const [error, setError] = useState("");
  const previous = answers.at(-1);
  const first = step === "answer";
  const privatePrompt = first && exercise.id === "personal";
  const adaptive = !prepared && !first;
  const active = !!reply || busy;
  const waiting = Boolean(!reply && adaptive && previous?.pending && !previous.source);
  const question =
    reply?.question ??
    (first
      ? { text: exercise.prompt }
      : questionFor(exercise, adaptive ? (previous?.text ?? "") : "", settings));

  async function close(quit = false) {
    await audio.clear(quit);
    onExit();
  }
  function complete(take: Take | null, text?: string) {
    setError("");
    add(take, text, !first);
    setReply(undefined);
    showTip(false);
    select(answers.length);
    setStep("review");
  }
  async function redo() {
    stopSpeaking();
    setBusy(true);
    try {
      await undo();
      setStep("answer");
    } catch (error) {
      setError(explain(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="session" key={step}>
      <PracticeBar
        title={exercise.title}
        busy={active}
        hasAnswers={answers.length > 0}
        close={close}
      />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {(first || step === "follow") && (
        <main className="focus">
          <span className="kicker">
            {first
              ? `Your answer · ${skills[exercise.skill]}`
              : waiting
                ? "Microphone off"
                : question.evidence
                  ? "Follow-up · Based on your answer"
                  : "Prepared follow-up"}
          </span>
          <StepTitle listener={first ? exercise.listener : undefined}>
            {waiting ? "Listening back to your answer…" : question.text}
          </StepTitle>
          {!waiting && (
            <div className="chips prompt-tools" inert={active}>
              <ReadAloud
                key={question.text}
                text={question.text}
                automatic={settings.narration && !busy && !privatePrompt}
                rate={settings.rate}
                voice={settings.voice}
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
          {tip && first && (
            <p className="cue" dir="auto">
              {exercise.cue}
            </p>
          )}
          {!first && previous && (
            <section className="previous" inert={active}>
              {previous.take && <Player take={previous.take} />}
              {previous.message && <p role="status">{previous.message}</p>}
              {!waiting && question.evidence && (
                <p className="hint">
                  You said “<bdi>{question.evidence}</bdi>”
                </p>
              )}
              <div className="chips">
                {(settings.english || !previous.take) && (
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
          {!waiting && !busy && (
            <Recorder
              english={settings.english && settings.captions}
              device={device}
              selectDevice={setDevice}
              checkInput={checkInput}
              onActive={(started) => setReply(started ? { question, mode: "record" } : undefined)}
              onTake={complete}
            />
          )}
          {!waiting && (
            <button
              type="button"
              inert={active}
              className="quiet"
              onClick={() => {
                stopSpeaking();
                setReply({ question, mode: "type" });
              }}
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
          onFollow={() => setStep("follow")}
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
          onBusy={setBusy}
          goBack={() => setStep("review")}
          close={close}
        />
      )}
      {reply?.mode === "type" && (
        <TypedAnswer close={() => setReply(undefined)} submit={(text) => complete(null, text)} />
      )}
    </div>
  );
}
