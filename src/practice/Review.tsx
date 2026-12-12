import { RotateCcw } from "lucide-react";
import { actions, takeLabel } from "../i18n/messages";
import { StepTitle } from "../ui/StepTitle";
import { AnswerReview } from "./AnswerReview";
import type { Exercise } from "./exercises";
import type { Answer } from "./useAnswers";

export function Review({
  answers,
  index,
  select,
  exercise,
  english,
  provider,
  change,
  onRetry,
  onFinish,
}: {
  answers: Answer[];
  index: number;
  select: (index: number) => void;
  exercise: Exercise;
  english: boolean;
  provider: boolean;
  change: (patch: Partial<Answer>) => void;
  onRetry: () => void;
  onFinish: () => void;
}) {
  const answer = answers[index];
  const otherTake = answers[index < 2 ? index + 2 : index - 2];
  if (!answer) return null;
  return (
    <main className="review page">
      <StepTitle>Listen back</StepTitle>
      <fieldset className="tabs" aria-label="Compare your answers">
        {answers.map((item, i) => (
          <button
            type="button"
            key={item.take?.id ?? `typed-${i}`}
            aria-pressed={i === index}
            onClick={() => select(i)}
          >
            {takeLabel(i, answers.length > 2)}
          </button>
        ))}
      </fieldset>
      <AnswerReview
        key={index}
        answer={answer}
        otherMark={otherTake?.bookmark}
        exercise={exercise}
        english={english}
        provider={provider}
        change={change}
        followUp={index % 2 === 1}
      />
      <div className="actions review-actions">
        {answers.length < 4 && (
          <button type="button" className="secondary" onClick={onRetry}>
            <RotateCcw />
            {actions.retry}
          </button>
        )}
        <button type="button" className="primary" onClick={onFinish}>
          {actions.finish}
        </button>
      </div>
    </main>
  );
}
