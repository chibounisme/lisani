import { RotateCcw } from "lucide-react";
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
  if (!answer) return null;
  return (
    <main className="review page">
      <StepTitle>Listen back</StepTitle>
      <fieldset className="tabs" aria-label="Compare your answers">
        {answers.map((item, i) => (
          <button
            type="button"
            key={item.take?.id ?? `typed-${Math.floor(i / 2)}-${i % 2}`}
            aria-pressed={i === index}
            onClick={() => select(i)}
          >
            {answers.length > 2 && `Take ${Math.floor(i / 2) + 1} · `}
            {i % 2 === 0 ? "Answer" : "Follow-up"}
          </button>
        ))}
      </fieldset>
      <AnswerReview
        key={index}
        answer={answer}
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
            Try again
          </button>
        )}
        <button type="button" className="primary" onClick={onFinish}>
          Finish
        </button>
      </div>
    </main>
  );
}
