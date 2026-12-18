import { format } from "../i18n/format";
import { dimensions, type Assessment as Result } from "./benchmark";
import { labels, outcomes } from "./ConversationStats";

type Props = {
  evaluation: { text: string; assessment: Result };
  offset: number;
  first: number;
  disabled: boolean;
  jump: (index: number) => void;
};

export function Assessment({ evaluation, offset, first, disabled, jump }: Props) {
  return (
    <section className="partner-feedback" aria-label="Partner feedback">
      <h2>AI assessment</h2>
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
                        Answer {format.count(number)} · Replay expired
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="link"
                        disabled={disabled}
                        key={id}
                        onClick={() => jump(number - first)}
                      >
                        Go to answer {format.count(number)}
                      </button>
                    );
                  })}
              </dd>
            </div>
          );
        })}
      </dl>
      <h2>Try this next</h2>
      <p dir="auto">{evaluation.text}</p>
    </section>
  );
}
