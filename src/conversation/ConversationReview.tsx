import { Play } from "lucide-react";
import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { review } from "../i18n/review";
import { useI18n } from "../i18n/useI18n";
import { AnswerReview } from "../practice/AnswerReview";
import { AnswerPicker, type ReviewSection, ReviewSections } from "../practice/ReviewControls";
import { Finish } from "../progress/Finish";
import { Button } from "../ui/Button";
import { changeView } from "../ui/changeView";
import { PageHeader } from "../ui/PageHeader";
import type { Playback } from "../ui/Player";
import { Assessment } from "./Assessment";
import { conversationSummary, type Feedback } from "./benchmark";
import { ConversationStats } from "./ConversationStats";
import { scenarioTitle } from "./scenarios";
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
  retry?: () => void;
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
  retry,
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
  const player = useRef<Playback>(null);
  const answerGroup = useRef<HTMLDivElement>(null);
  const [section, setSection] = useState<ReviewSection>(
    feedback && !("error" in feedback) ? "feedback" : "answers",
  );
  const editing = step === "edit";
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
      title: item.scene ? scenarioTitle(item.scene, language) : undefined,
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
  const firstIndex = response.offset + 1 - first.number;
  function replayFirst() {
    const start = answers[firstIndex];
    if (!start) return;
    jump(firstIndex);
    player.current?.listen({ startMs: 0, endMs: start.take.durationMs });
  }
  function jump(i: number) {
    flushSync(() => {
      select(i);
      setSection("answers");
    });
    const tab = answerGroup.current?.querySelector<HTMLButtonElement>("[aria-pressed=true]");
    const target = tab ?? session.current?.querySelector<HTMLButtonElement>(".player .play");
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "center" });
  }
  return (
    <>
      <main className="page" hidden={finish}>
        {(!finish || reviewScroll !== undefined) && (
          <PageHeader step title={copy.title} subtitle={scene && scenarioTitle(scene, language)} />
        )}
        <div className="review">
          <ReviewSections section={section} select={setSection} editing={editing} />
          {section !== "feedback" && (
            <AnswerPicker
              ref={answerGroup}
              numbers={turns.map((t) => t.id)}
              current={response.number}
              editing={editing}
              select={(number) => select(number - first.number)}
            />
          )}
          {section === "feedback" && !feedback && <p>{copy.noFeedback}</p>}
          {section === "feedback" && feedback && response.offset !== responses.at(-1)?.offset && (
            <p>{copy.noFeedback}</p>
          )}

          {feedback && "error" in feedback && response.offset === responses.at(-1)?.offset && (
            <p role="alert">{copy.errors[feedback.error]}</p>
          )}
          {section === "feedback" && summary?.evaluation && (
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
          {section === "answers" && response.prompt && (
            <div className="grid gap-1">
              <span className="hint">{copy.question}</span>
              <h2 className="partner-question" dir="auto">
                {response.prompt}
              </h2>
            </div>
          )}
          {section !== "feedback" && (
            <AnswerReview
              timing={section === "timing"}
              key={`answer-${answer.take.id}`}
              player={player}
              answer={answer}
              exercise={exercise}
              language={response.language}
              captions={captions}
              editing={step === "edit"}
              edit={(active) => setStep(active ? "edit" : "review")}
              change={(patch) => patchAnswer(answer.take.id, patch)}
            />
          )}
          {!editing && section === "feedback" && firstIndex >= 0 && (
            <Button variant="link" onClick={replayFirst}>
              <Play />
              {copy.listen}
            </Button>
          )}
          {!editing && summary?.totals && (
            <ConversationStats
              key={`conversation-${response.offset}`}
              totals={summary.totals}
              exercise={exercise}
              language={response.language}
              replayable={summary.replayable}
            />
          )}
          {!editing && (
            <div className="actions review-actions">
              {children}
              {retry && <Button onClick={retry}>{copy.retry}</Button>}
              <Button
                ref={finishButton}
                variant="primary"
                onClick={() =>
                  changeView(() => {
                    rememberScroll(session.current?.scrollTop ?? 0);
                    setStep("finish");
                  })
                }
              >
                {actions.finish}
              </Button>
            </div>
          )}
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
