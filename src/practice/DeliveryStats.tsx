import type { Delivery } from "../desktop";
import { format } from "../i18n/format";

function values(delivery: Delivery, pace: number | null): Record<string, string | null> {
  return {
    Speech: `${format.decimal(delivery.speechMs / 1000)} s`,
    "Internal gaps": format.count(delivery.gaps.length),
    "Overall pace": pace === null ? null : `${format.count(pace)} wpm`,
  };
}

export function DeliveryStats({ delivery, pace }: { delivery: Delivery; pace: number | null }) {
  return (
    <dl className="stats">
      {Object.entries(values(delivery, pace)).map(
        ([label, value]) =>
          value && (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ),
      )}
    </dl>
  );
}
