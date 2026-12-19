import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { callMessages } from "../i18n/conversation";
import { review } from "../i18n/review";
import { useI18n } from "../i18n/useI18n";
import { AnswerReview } from "../practice/AnswerReview";
import { Finish } from "../progress/Finish";
import { changeView } from "../ui/changeView";
import { PageHeader } from "../ui/PageHeader";
import { Assessment } from "./Assessment";
import { conversationSummary, type Feedback } from "./benchmark";
import { ConversationStats } from "./ConversationStats";
import type { useConversation } from "./useConversation";

export type ReviewStep = "review" | "edit" | "finish";

type Props = {
  conversation: Pick<ReturnType<typeof useConversation>, "answers" | "patchAnswer" | "close">;
  feedback?: Feedback;
  captions: boolean;
  summaryByDefault: boolean;
  session: RefObject<HTMLDivElement | null>;
  step: ReviewStep;
  setStep: (step: ReviewStep) => void;
  children: ReactNode;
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
}: Props) {
  const { language, format, actions } = useI18n();
  const copy = review[language];
  const { answers: responses, patchAnswer, close } = conversation;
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
  const first = responses[0];
  if (!answer || !response || !first) return null;
  const scene = response.scene;
  const exercise = "conversation-personal";
  const summaries = new Map<number, ReturnType<typeof conversationSummary>>();
  for (const item of responses) {
    if (!summaries.has(item.offset))
      summaries.set(item.offset, conversationSummary(responses, item, feedback));
  }
  const summary = summaries.get(response.offset);
  const turns = responses.map((item) => {
    const group = summaries.get(item.offset);
    return {
      label: copy.answer(format.count(item.number)),
      id: item.number,
      offset: item.offset,
      language: item.language,
      conversation: item.completed ? group?.totals : undefined,
      review:
        item.completed && item.scene && group?.totals
          ? {
              scene: item.scene,
              answerNumber: item.number - item.offset,
              feedback: group.evaluation,
            }
          : undefined,
      pending: item.completed && !!group?.pending,
    };
  });
  function jump(i: number) {
    flushSync(() => select(i));
    const tab = answerGroup.current?.querySelector<HTMLButtonElement>("[aria-pressed=true]");
    tab?.focus({ preventScroll: true });
    (tab ?? session.current?.querySelector(".player"))?.scrollIntoView({ block: "center" });
  }
  return (
    <>
      <main className="page" hidden={finish}>
        {(!finish || reviewScroll !== undefined) && (
          <PageHeader step title={copy.title} subtitle={callMessages[language].rehearsal} />
        )}
        <div className="surface review">
          {scene && (
            <p className="reflection">
              {copy.scene} · <bdi>{scene.situation}</bdi>
              <br />
              {callMessages[language].listener} · <bdi>{scene.listener}</bdi>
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
            <p role="alert">{copy.errors[feedback.error]}</p>
          )}
          {summary?.evaluation && (
            <Assessment
              evaluation={summary.evaluation}
              navigation={{
                first: first.number,
                offset: response.offset,
                jump,
                disabled: step === "edit",
              }}
            />
          )}
          {summary?.changed && <p role="status">{copy.changed}</p>}
          {!response.completed && <p className="hint">{copy.incomplete}</p>}
          {turns.length > 1 && (
            <fieldset
              ref={answerGroup}
              className="tabs"
              aria-label={copy.answers}
              disabled={step === "edit"}
            >
              {turns.map(({ id, label }, i) => (
                <button key={id} type="button" aria-pressed={index === i} onClick={() => select(i)}>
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
              {actions.finish}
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
