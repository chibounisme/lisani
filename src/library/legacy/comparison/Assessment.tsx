import { useI18n } from "../../../i18n/useI18n";
import { Button } from "../../../ui/Button";
import { benchmark } from "../messages/benchmark";
import { review } from "../messages/review";
import { type Benchmark, dimensions, type Assessment as Result } from "./benchmark";

type Props = {
  navigation?: {
    numbers: number[];
    jump: (id: number) => void;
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
                    return !navigation.numbers.includes(id) ? (
                      <span className="hint" key={id}>
                        {copy.expired(format.count(id))}
                      </span>
                    ) : (
                      <Button variant="link" key={id} onClick={() => navigation.jump(id)}>
                        {copy.jump(format.count(id))}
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
