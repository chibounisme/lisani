import { benchmark } from "../i18n/benchmark";
import { review } from "../i18n/review";
import { useI18n } from "../i18n/useI18n";
import { dimensions, type Assessment as Result } from "./benchmark";

type Props = {
  evaluation: { text: string; assessment: Result };
  offset: number;
  first: number;
  disabled: boolean;
  jump: (index: number) => void;
};

export function Assessment({ evaluation, offset, first, disabled, jump }: Props) {
  const { language, format } = useI18n();
  const copy = review[language];
  const { outcomes, labels } = benchmark[language];
  return (
    <section className="partner-feedback" aria-label={copy.feedback}>
      <h2>{copy.assessment}</h2>
      <dl className="assessment">
        {dimensions.map((key) => {
          const judgment = evaluation.assessment[key];
          return (
            <div key={key}>
              <dt>{outcomes[key]}</dt>
              <dd>
                <span>{labels[judgment.rating]}</span>
                <p dir="auto">{judgment.reason}</p>
                {evaluation.assessment.answers > 1 &&
                  judgment.evidence.map((id) => {
                    const number = offset + id;
                    return number < first ? (
                      <span className="hint" key={id}>
                        {copy.expired(format.count(number))}
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="link"
                        disabled={disabled}
                        key={id}
                        onClick={() => jump(number - first)}
                      >
                        {copy.jump(format.count(number))}
                      </button>
                    );
                  })}
              </dd>
            </div>
          );
        })}
      </dl>
      <h2>{copy.next}</h2>
      <p dir="auto">{evaluation.text}</p>
    </section>
  );
}
