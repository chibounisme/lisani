import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react";
import { format } from "../i18n/format";
import { AnswerReview } from "../practice/AnswerReview";
import { useTranscripts } from "../practice/useAnswers";
import { Finish } from "../progress/Finish";
import { changeView } from "../ui/changeView";
import { PageHeader } from "../ui/PageHeader";
import { Assessment } from "./Assessment";
import { conversationSummary, type Feedback } from "./benchmark";
import { ConversationStats } from "./ConversationStats";
import type { Scenario } from "./scenes";
import type { useConversation } from "./useConversation";

export type ReviewStep = "review" | "edit" | "finish";

type Props = {
  conversation: Pick<
    ReturnType<typeof useConversation>,
    "answers" | "patchAnswer" | "transcribe" | "close"
  >;
  feedback?: Feedback;
  captions: boolean;
  summaryByDefault: boolean;
  session: RefObject<HTMLDivElement | null>;
  step: ReviewStep;
  setStep: (step: ReviewStep) => void;
  children: ReactNode;
  scenario: Scenario;
};

export function ConversationReview({
  conversation,
  feedback,
  captions,
  summaryByDefault,
  session,
  step,
  setStep,
  children,
  scenario,
}: Props) {
  const { answers: responses, patchAnswer, transcribe, close } = conversation;
  const finish = step === "finish";
  const finishButton = useRef<HTMLButtonElement>(null);
  const [reviewScroll, rememberScroll] = useState<number>();
  useLayoutEffect(() => {
    if (!session.current) return;
    if (finish || reviewScroll === undefined) session.current.scrollTop = 0;
    else {
      session.current.scrollTop = reviewScroll;
      finishButton.current?.focus({ preventScroll: true });
      finishButton.current?.scrollIntoView({ block: "nearest" });
    }
  }, [finish, reviewScroll, session]);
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
    <>
      <main className="page" hidden={finish}>
        {(!finish || reviewScroll !== undefined) && (
          <PageHeader step title="Review" subtitle={scenario.title} />
        )}
        <div className="surface review">
          {response.scene && (
            <p className="reflection">
              {"goal" in response.scene ? (
                <>
                  Your goal · <bdi>{response.scene.goal}</bdi>
                </>
              ) : (
                <>
                  Your scene · <bdi>{response.scene.situation}</bdi>
                </>
              )}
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
            <p role="status">The transcript changed. The original assessment no longer applies.</p>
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
            {children}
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
          summaryByDefault={summaryByDefault}
          goBack={() => changeView(() => setStep("review"))}
          close={close}
        />
      )}
    </>
  );
}
