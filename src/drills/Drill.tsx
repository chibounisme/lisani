import { useState } from "react";
import { audio, explain, type Take } from "../desktop";
import { format } from "../i18n/format";
import { PracticeBar } from "../practice/PracticeBar";
import { useAnswers } from "../practice/useAnswers";
import type { Preferences } from "../preferences";
import { Finish } from "../progress/Finish";
import { StepTitle } from "../ui/StepTitle";
import { DrillReview } from "./DrillReview";
import { incomplete, reviewable } from "./decisions";
import { Handoff } from "./Handoff";
import {
  type Attempt,
  type Choice,
  type DrillMode,
  type PauseMarks,
  titles,
  type Variant,
} from "./modes";
import { continuation, firstTurn, turnsNeeded } from "./plans";
import { Respond } from "./Respond";
import { type Setup, StartOptions } from "./StartOptions";
import "../styles/drills.css";

type Step =
  | { phase: "start" }
  | { phase: "speak"; entry: Attempt; origin?: number }
  | { phase: "handoff" | "review" | "finish"; index: number };
type Props = { mode: DrillMode; settings: Preferences; onExit: () => void };

export function Drill({ mode, settings, onExit }: Props) {
  const [setup, configure] = useState<Setup>({ test: false, alternate: false, passage: "" });
  const [variant] = useState<Variant>(
    () => ([1, 2, 3] as const)[Math.floor(Math.random() * 3)] ?? 1,
  );
  const [step, go] = useState<Step>({ phase: "start" });
  const [attempts, record] = useState<Attempt[]>([]);
  const { answers, add, change, undo, checkInput } = useAnswers(settings.english);
  const entries = reviewable(attempts, answers);
  const [notes, write] = useState<Record<string, string>>({});
  const [device, selectDevice] = useState(settings.device);
  const [busy, lock] = useState(false);
  const [captions, showCaptions] = useState(true);
  const [error, report] = useState("");
  const testTurn = firstTurn(mode, variant, setup.alternate, "");
  const passage = setup.custom ? setup.passage : "";
  const opening = setup.test ? testTurn : firstTurn(mode, 0, setup.alternate, passage);
  const entry: Attempt = step.phase === "speak" ? step.entry : { turn: opening, test: setup.test };
  const noteGroup = entry.turn.seats?.join("-") ?? "";
  const index = "index" in step ? step.index : entries.length;
  const current = entries[index];
  const resume = current && continuation(current, entries.length);
  const repeatReading = mode === "pacing" && !!current?.turn.line && !!resume;
  const origin = step.phase === "speak" ? step.origin : undefined;
  const answer = answers[index];
  const checking = entries.some((e, i) => e.test && answers[i]?.pending && !answers[i]?.signal);
  const turns = entries.map((e, i) => ({
    label: `${format.count(i + 1)} · ${e.test ? "Test · " : ""}${e.turn.label}`,
    id: `${e.incomplete ? "incomplete" : e.test ? "test" : "drill"}-${mode}`,
    pending: e.test && checking,
  }));
  const canTest =
    !repeatReading &&
    !entries.some((item) => item.test) &&
    entries.length + turnsNeeded(testTurn) <= 6;
  const choices = opening.choices?.[0];

  const review = (i: number) => go({ phase: "review", index: i });
  async function close(quit = false) {
    await audio.clear(quit);
    onExit();
  }
  function submit(take: Take | null, text?: string, marks?: PauseMarks) {
    add(take, text);
    const next = [...entries, { ...entry, marks }];
    record(next);
    if (take?.interrupted && entry.test) {
      stopTest(next);
    } else if (entry.turn.choices && !entry.single && (!entry.turn.line || entry.test)) {
      go({ phase: "handoff", index });
    } else review(index);
  }
  function patch(changes: Partial<Attempt>) {
    record((items) => items.map((item, i) => (i === index ? { ...item, ...changes } : item)));
  }
  function stopTest(items: Attempt[]) {
    record(incomplete(items));
    review(items.length - 1);
  }
  function advance(choice: Choice) {
    if ("next" in choice) {
      if (current?.test && choice.match) patch({ selection: choice });
      const marks = current?.turn.line === choice.next.line ? current?.marks : undefined;
      go({
        phase: "speak",
        origin: index,
        entry: { turn: choice.next, test: current?.test ?? false, marks },
      });
    } else {
      patch({ selection: choice });
      review(index);
    }
  }
  async function redo() {
    if (!current || busy) return;
    report("");
    lock(true);
    try {
      await undo();
      record((items) => items.slice(0, -1));
      const { turn, test, marks } = current;
      go({ phase: "speak", entry: { turn, test, marks } });
    } catch (error) {
      report(explain(error));
    } finally {
      lock(false);
    }
  }
  function startTest() {
    go({ phase: "speak", entry: { turn: testTurn, test: true } });
  }
  const screen = step.phase === "finish" ? "review" : step.phase;
  const session = (
    <div className="session drills" key={`${screen}${index}`}>
      <PracticeBar
        busy={busy || step.phase === "finish"}
        hasAnswers={entries.length > 0 || !!setup.passage || Object.values(notes).some(Boolean)}
        close={close}
      />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {(step.phase === "start" || step.phase === "speak") && (
        <main className="page drill-page" aria-label={titles[mode]}>
          <StepTitle>{entry.turn.prompt}</StepTitle>
          {step.phase === "start" && (
            <div className="drill-options" inert={busy}>
              <StartOptions mode={mode} setup={setup} update={configure} />
            </div>
          )}
          <Respond
            key={step.phase === "start" ? `${setup.test}-${setup.alternate}-${passage}` : index}
            entry={entry}
            settings={settings}
            device={device}
            selectDevice={selectDevice}
            active={busy}
            onActive={lock}
            checkInput={checkInput}
            captions={captions}
            showCaptions={showCaptions}
            notes={notes[noteGroup] ?? ""}
            write={(text) => write({ ...notes, [noteGroup]: text })}
            submit={submit}
          >
            {step.phase === "start" &&
              !entry.test &&
              mode === "presentation" &&
              choices &&
              "next" in choices && (
                <button type="button" className="quiet" onClick={() => advance(choices)}>
                  Practise Q&amp;A
                </button>
              )}
            {entries.length > 0 && (
              <button
                type="button"
                className="quiet"
                onClick={() =>
                  entry.test ? stopTest(entries) : review(origin ?? entries.length - 1)
                }
              >
                {entry.test ? "Stop test" : "Back to review"}
              </button>
            )}
          </Respond>
        </main>
      )}
      {step.phase === "handoff" && current && answer && (
        <Handoff
          entry={current}
          answer={answer}
          settings={settings}
          change={(patch) => change(index, patch)}
          advance={advance}
          busy={busy}
          redo={index === entries.length - 1 ? redo : undefined}
          stop={() => (current.test ? stopTest(entries) : review(index))}
        />
      )}
      {screen === "review" && current && (
        <DrillReview
          settings={settings}
          entries={entries}
          answers={answers}
          labels={turns.map((turn) => turn.label)}
          index={index}
          select={review}
          change={(part) => {
            if ("bookmark" in part && part.bookmark !== answer?.bookmark)
              patch({ note: undefined });
            if (!current.test && "text" in part && part.text !== answer?.text)
              patch({ selection: undefined });
            change(index, part);
          }}
          save={patch}
          resume={
            resume
              ? {
                  label: resume === "choose" ? "Continue call" : resume.label,
                  run: () =>
                    resume === "choose" ? go({ phase: "handoff", index }) : advance(resume),
                }
              : undefined
          }
          retry={
            !repeatReading && entries.length < 6
              ? () =>
                  go({
                    phase: "speak",
                    origin: index,
                    entry: { turn: current.turn, test: false, single: true, marks: current.marks },
                  })
              : undefined
          }
          startTest={canTest ? startTest : undefined}
          finish={() => go({ phase: "finish", index })}
        />
      )}
    </div>
  );
  return (
    <>
      {session}
      {step.phase === "finish" && (
        <Finish
          answers={answers}
          turns={turns}
          exercise={{ id: `drill-${mode}` }}
          initial={index}
          summaryByDefault={settings.history}
          goBack={() => review(index)}
          close={close}
        />
      )}
    </>
  );
}
