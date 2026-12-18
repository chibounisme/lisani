import { models, names } from "../conversation/partners";
import { usage } from "../i18n/usage";
import { useI18n } from "../i18n/useI18n";
import type { Totals } from "./totals";

// Older usage can outlive a model in the partner picker.
export function modelName(id: string) {
  const known = models.find((model) => model === id);
  return known ? names[known] : id;
}

export const metrics = ["cost", "sessions", "replies", "tokens"] as const;
export type Metric = (typeof metrics)[number];

export function useMetrics() {
  const { format, language, timing } = useI18n();
  const copy = usage[language];

  function reading(stats: Totals, metric: Metric) {
    const value = stats[metric];
    if (value === null) return timing.missing;
    const partial =
      (metric === "cost" && stats.priced < stats.replies) ||
      (metric === "tokens" && stats.counted < stats.replies);
    const text = metric === "cost" ? format.dollars(value) : format.number(value);
    return partial ? copy.partial(text) : text;
  }

  function coverage({ priced, counted, replies }: Totals) {
    const total = format.number(replies);
    if (priced === counted) {
      if (priced === replies) return "";
      if (!priced) return copy.missing;
      return copy.coverage(format.number(priced), total);
    }
    const cost = priced === 0 ? copy.noCost : copy.priced(format.number(priced), total);
    return counted === replies ? cost : `${cost} ${copy.counted(format.number(counted), total)}`;
  }

  return { format, copy, reading, coverage, unavailable: timing.missing };
}
