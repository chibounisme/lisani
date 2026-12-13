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
  onFollow,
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
  onFollow: () => void;
  onFinish: () => void;
}) {
  const answer = answers[index];
  if (!answer) return null;
  const otherTake = answers.find((item) => item !== answer && item.followUp === answer.followUp);
  const canFollow = !answer.followUp && index === answers.length - 1;
  const canRetry = answers.filter((item) => !item.followUp).length < 2;
  return (
    <main className="review page">
      <div className="bar">
        <StepTitle>{answer.take ? "Listen back" : "Review"}</StepTitle>
        <span className="hint">{exercise.title}</span>
      </div>
      {answers.length > 1 && (
        <fieldset className="tabs" aria-label="Compare your answers">
          {answers.map((item, i) => (
            <button
              type="button"
              key={item.take?.id ?? `typed-${i}`}
              aria-pressed={i === index}
              onClick={() => select(i)}
            >
              {takeLabel(i, answers)}
            </button>
          ))}
        </fieldset>
      )}
      <AnswerReview
        key={index}
        answer={answer}
        otherMark={otherTake?.bookmark}
        comparison={
          otherTake && !answer.followUp
            ? { round: index === 0 ? 2 : 1, answer: otherTake }
            : undefined
        }
        exercise={exercise}
        english={english}
        provider={provider}
        change={change}
        followUp={!!answer.followUp}
        task={
          exercise.id === "personal"
            ? exercise.title
            : answer.followUp
              ? `Reply to a follow-up about ${exercise.title}`
              : exercise.prompt
        }
      />
      <div className="actions review-actions">
        {canFollow && (
          <button type="button" className="quiet follow" onClick={onFollow}>
            Ask a follow-up
          </button>
        )}
        {canRetry && (
          <button type="button" className="quiet" onClick={onRetry}>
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
