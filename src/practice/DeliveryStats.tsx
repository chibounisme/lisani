import type { Delivery } from "../desktop";
import { format } from "../i18n/format";
import { wordsPerMinute } from "./feedback";
import type { Answer } from "./useAnswers";

export type Comparison = { round: number; answer: Answer };

function values(delivery: Delivery, pace: number | null): Record<string, string | null> {
  return {
    Speech: `${format.decimal(delivery.speechMs / 1000)} s`,
    "Internal gaps": format.count(delivery.gaps.length),
    "Overall pace": pace === null ? null : `${format.count(pace)} wpm`,
    "Pitch range": delivery.pitchHz
      ? `${delivery.pitchHz.map(format.count).join(" to ")} Hz`
      : null,
  };
}

export function DeliveryStats({
  delivery,
  pace,
  other,
}: {
  delivery: Delivery;
  pace: number | null;
  other?: Comparison;
}) {
  const second = other?.answer;
  const compare =
    second?.delivery &&
    values(
      second.delivery,
      pace !== null && second.take ? wordsPerMinute(second.text, second.take.durationMs) : null,
    );
  return (
    <dl className="stats">
      {Object.entries(values(delivery, pace)).map(
        ([label, value]) =>
          value && (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
              {other && compare?.[label] && (
                <dd className="against">
                  Take {format.count(other.round)} · {compare[label]}
                </dd>
              )}
            </div>
          ),
      )}
    </dl>
  );
}
