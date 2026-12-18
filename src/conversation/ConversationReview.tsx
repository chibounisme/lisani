import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { format } from "../i18n/format";
import { AnswerReview } from "../practice/AnswerReview";
import { PracticeSession } from "../practice/PracticeSession";
import { useAnswers } from "../practice/useAnswers";
import type { Preferences } from "../preferences";
import { Finish } from "../progress/Finish";
import { changeView } from "../ui/changeView";
import { PageHeader } from "../ui/PageHeader";
import { useOnline } from "../ui/useOnline";
import type { Scenario } from "./scenes";
import type { Response } from "./useConversation";

type Props = {
  responses: Response[];
  settings: Preferences;
  scenario: Scenario;
  close: (quit?: boolean) => Promise<void>;
};

export function ConversationReview({ responses, settings, scenario, close }: Props) {
  const [step, setStep] = useState<"review" | "edit" | "finish">(
    settings.partner.review ? "review" : "finish",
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
  const online = useOnline();
  const [index, select] = useState(responses.length - 1);
  const { answers, change, transcribe } = useAnswers(
    settings.english,
    responses.map((r) => r.answer),
  );
  const checked = useRef(new Set<number>());
  const check = useEffectEvent(transcribe);
  const answer = answers[index];
  const response = responses[index];
  useEffect(() => {
    const take = answer?.take;
    if (
      finish ||
      !take ||
      !response?.english ||
      !settings.english ||
      answer.text ||
      checked.current.has(take.id)
    )
      return;
    checked.current.add(take.id);
    void check(take);
  }, [answer, response, finish, settings.english]);
  if (!answer || !response) return null;
  const turns = responses.map((item, i) => ({
    id: `conversation-${scenario.id}`,
    label: `Answer ${format.count(i + 1)}`,
    pending: !!item.answer.pending,
    english: settings.english && item.english,
  }));
  return (
    <PracticeSession ref={session} busy={step !== "review"} hasAnswers close={close}>
      {(exit) => (
        <>
          <main className="page" hidden={finish}>
            {(!finish || reviewScroll !== undefined) && (
              <PageHeader step title="Review" subtitle={scenario.title} />
            )}
            <div className="surface review">
              {turns.length > 1 && (
                <fieldset className="tabs" aria-label="Your answers" disabled={step === "edit"}>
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
                key={index}
                answer={answer}
                goal={scenario.id === "personal" ? response.goal : undefined}
                english={settings.english && response.english}
                provider={online && settings.provider && response.coaching}
                editing={step === "edit"}
                edit={(active) => setStep(active ? "edit" : "review")}
                change={(patch) => change(index, patch)}
                task={
                  scenario.id === "personal" ? scenario.title : response.prompt || scenario.title
                }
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
