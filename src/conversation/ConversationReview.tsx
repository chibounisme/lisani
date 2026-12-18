import { useEffect, useEffectEvent, useRef, useState } from "react";
import { format } from "../i18n/format";
import { AnswerReview } from "../practice/AnswerReview";
import { PracticeBar } from "../practice/PracticeBar";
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
  const [finish, setFinish] = useState(!settings.partner.review);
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
    <div className="session">
      <PracticeBar busy={finish} hasAnswers close={close} />
      <main className="page">
        <PageHeader step title="Review" subtitle={scenario.title} />
        <div className="surface review">
          {turns.length > 1 && (
            <fieldset className="tabs" aria-label="Your answers">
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
            change={(patch) => change(index, patch)}
            task={scenario.id === "personal" ? scenario.title : response.prompt || scenario.title}
          />
          <div className="actions review-actions">
            <button type="button" className="primary prominent" onClick={() => setFinish(true)}>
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
          goBack={() => setFinish(false)}
          close={close}
        />
      )}
    </div>
  );
}
