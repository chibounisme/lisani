import { useLayoutEffect, useRef, useState } from "react";
import { format } from "../i18n/format";
import { AnswerReview } from "../practice/AnswerReview";
import { PracticeSession } from "../practice/PracticeSession";
import { type useAnswers, useTranscripts } from "../practice/useAnswers";
import type { Preferences } from "../preferences";
import { Finish } from "../progress/Finish";
import { changeView } from "../ui/changeView";
import { PageHeader } from "../ui/PageHeader";
import { Assessment } from "./Assessment";
import { conversationSummary, type Feedback, type Response } from "./benchmark";
import { ConversationStats } from "./ConversationStats";
import type { Scenario } from "./scenes";

type Props = Pick<ReturnType<typeof useAnswers>, "patchAnswer" | "transcribe"> & {
  responses: Response[];
  feedback?: Feedback;
  captions: boolean;
  settings: Preferences;
  scenario: Scenario;
  close: (quit?: boolean) => Promise<void>;
};

export function ConversationReview({
  responses,
  patchAnswer,
  transcribe,
  feedback,
  captions,
  settings,
  scenario,
  close,
}: Props) {
  const [step, setStep] = useState<"review" | "edit" | "finish">(
    !feedback && !settings.partner.review ? "finish" : "review",
  );
  const finish = step === "finish";
  const session = useRef<HTMLDivElement>(null);
  const finishButton = useRef<HTMLButtonElement>(null);
  const [reviewScroll, rememberScroll] = useState<number>();
  useLayoutEffect(() => {
    if (!session.current) return;
    if (finish) session.current.scrollTop = 0;
    else if (reviewScroll !== undefined) {
      session.current.scrollTop = reviewScroll;
      finishButton.current?.focus({ preventScroll: true });
      finishButton.current?.scrollIntoView({ block: "nearest" });
    }
  }, [finish, reviewScroll]);
  const [index, select] = useState(responses.length - 1);
  const answers = responses.map((r) => r.answer);
  const answerGroup = useRef<HTMLFieldSetElement>(null);
  const answer = answers[index];
  const response = responses[index];
  useTranscripts(responses, !finish && captions ? response?.offset : undefined, transcribe);
  const first = responses[0];
  if (!answer || !response || !first) return null;
  const exercise = `conversation-${scenario.id}`;
  const summaries = new Map<number, ReturnType<typeof conversationSummary>>();
  for (const item of responses) {
    if (!summaries.has(item.offset))
      summaries.set(item.offset, conversationSummary(responses, item, feedback));
  }
  const summary = summaries.get(response.offset);
  const turns = responses.map((item) => {
    const group = summaries.get(item.offset);
    return {
      label: `Answer ${format.count(item.number)}`,
      language: item.language,
      conversation: item.completed ? group?.totals : undefined,
      pending: item.completed && !!group?.pending,
    };
  });
  function jump(i: number) {
    changeView(
      () => select(i),
      () => {
        const tab = answerGroup.current?.querySelector<HTMLButtonElement>("[aria-pressed=true]");
        tab?.focus({ preventScroll: true });
        (tab ?? session.current?.querySelector(".player"))?.scrollIntoView({ block: "center" });
      },
    );
  }
  return (
    <PracticeSession ref={session} busy={step !== "review"} hasAnswers close={close}>
      {(exit) => (
        <>
          <main className="page" hidden={finish}>
            {(!finish || reviewScroll !== undefined) && (
              <PageHeader step title="Review" subtitle={scenario.title} />
            )}
            <div className="surface review">
              {response.goal && (
                <p className="reflection">
                  Your goal · <bdi>{response.goal}</bdi>
                </p>
              )}
              {summary?.totals && (
                <ConversationStats
                  key={`conversation-${response.offset}`}
                  totals={summary.totals}
                  exercise={exercise}
                  language={response.language}
                  replayable={summary.replayable}
                />
              )}
              {feedback && "error" in feedback && response.offset === responses.at(-1)?.offset && (
                <p role="alert">{feedback.error}</p>
              )}
              {summary?.evaluation && (
                <Assessment
                  evaluation={summary.evaluation}
                  first={first.number}
                  offset={response.offset}
                  jump={jump}
                  disabled={step === "edit"}
                />
              )}
              {summary?.changed && (
                <p role="status">
                  The transcript changed. The original assessment no longer applies.
                </p>
              )}
              {!response.completed && (
                <p className="hint">
                  This recording had no completed reply. It is excluded from the conversation
                  measurements.
                </p>
              )}
              {turns.length > 1 && (
                <fieldset
                  ref={answerGroup}
                  className="tabs"
                  aria-label="Your answers"
                  disabled={step === "edit"}
                >
                  {turns.map(({ label }, i) => (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={index === i}
                      onClick={() => {
                        if (index !== i) changeView(() => select(i));
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </fieldset>
              )}
              {response.prompt && (
                <p className="partner-question" dir="auto">
                  {response.prompt}
                </p>
              )}
              <AnswerReview
                key={`answer-${answer.take.id}`}
                answer={answer}
                exercise={exercise}
                language={response.language}
                captions={captions}
                editing={step === "edit"}
                edit={(active) => setStep(active ? "edit" : "review")}
                change={(patch) => patchAnswer(answer.take.id, patch)}
              />
              <div className="actions review-actions">
                {exit}
                <button
                  type="button"
                  ref={finishButton}
                  className="primary prominent"
                  disabled={step === "edit"}
                  onClick={() =>
                    changeView(() => {
                      rememberScroll(session.current?.scrollTop ?? 0);
                      setStep("finish");
                    })
                  }
                >
                  Finish
                </button>
              </div>
            </div>
          </main>
          {finish && (
            <Finish
              answers={answers}
              exercise={exercise}
              turns={turns}
              initial={index}
              summaryByDefault={settings.history}
              goBack={() => changeView(() => setStep("review"))}
              close={close}
            />
          )}
        </>
      )}
    </PracticeSession>
  );
}
