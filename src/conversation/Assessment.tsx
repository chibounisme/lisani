import { benchmark } from "../i18n/benchmark";
import { review } from "../i18n/review";
import { useI18n } from "../i18n/useI18n";
import { Button } from "../ui/Button";
import { type Benchmark, dimensions, type Assessment as Result } from "./benchmark";

type Props = {
  navigation?: {
    offset: number;
    first: number;
    disabled: boolean;
    jump: (index: number) => void;
  };
} & (
  | { evaluation: { text: string; assessment: Result }; ratings?: never }
  | { evaluation?: never; ratings: NonNullable<Benchmark["assessment"]> }
);

export function Assessment({ evaluation, ratings, navigation }: Props) {
  const { language, format } = useI18n();
  const copy = review[language];
  const { outcomes, labels } = benchmark[language];
  return (
    <section className="partner-feedback" aria-label={copy.feedback}>
      {evaluation && (
        <div className="grid gap-2">
          <h2>{copy.next}</h2>
          <p dir="auto" className="quotation">
            {evaluation.text}
          </p>
        </div>
      )}
      <dl className="assessment surface">
        {dimensions.map((key) => {
          const judgment = evaluation?.assessment[key];
          const rating = evaluation ? evaluation.assessment[key].rating : ratings[key];
          return (
            <div key={key}>
              <dt>{outcomes[key]}</dt>
              <dd>
                <span>{labels[rating]}</span>
                {judgment && <p dir="auto">{judgment.reason}</p>}
                {evaluation &&
                  judgment &&
                  evaluation.assessment.answers > 1 &&
                  judgment.evidence.map((id) => {
                    if (!navigation)
                      return (
                        <span key={id} className="hint">
                          {copy.answer(format.count(id))}
                        </span>
                      );
                    const { offset, first, jump, disabled } = navigation;
                    const number = offset + id;
                    return number < first ? (
                      <span className="hint" key={id}>
                        {copy.expired(format.count(number))}
                      </span>
                    ) : (
                      <Button
                        variant="link"
                        disabled={disabled}
                        key={id}
                        onClick={() => jump(number - first)}
                      >
                        {copy.jump(format.count(number))}
                      </Button>
                    );
                  })}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
