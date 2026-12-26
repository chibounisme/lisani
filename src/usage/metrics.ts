import { names } from "../conversation/partners";
import { usage } from "../i18n/usage";
import { useI18n } from "../i18n/useI18n";
import type { Totals } from "./totals";

// Older usage can outlive a model in the partner picker.
export function modelName(id: string) {
  if (id === "gpt-6.3-astra") return "GPT-6.3 Astra";
  return Object.entries(names).find(([model]) => model === id)?.[1] ?? id;
}

const legacy = ["cost", "sessions", "replies", "tokens"] as const;
const live = ["cost", "sessions", "activeMs", "videoMs"] as const;
const reviews = ["cost", "sessions", "requests", "tokens"] as const;
export function metrics(stats: Totals) {
  return stats.live ? live : stats.reviews ? reviews : legacy;
}
export type Metric = ReturnType<typeof metrics>[number];

export function useMetrics() {
  const { format, language, timing } = useI18n();
  const copy = usage[language];

  function reading(stats: Totals, metric: Metric) {
    const value = stats[metric];
    if (value === null) return timing.missing;
    if (metric === "activeMs" || metric === "videoMs") return format.duration(value);
    const partial =
      (metric === "cost" && stats.priced < stats.records) ||
      (metric === "tokens" && stats.counted < stats.requests);
    const text = metric === "cost" ? format.dollars(value) : format.number(value);
    return partial ? copy.partial(text) : text;
  }

  function coverage({ priced, counted, replies, records, live, reviews, requests }: Totals) {
    if (reviews) {
      return [
        copy.reviewCosts,
        priced < records && copy.unknownCharges,
        counted < requests && copy.unknownTokens,
      ]
        .filter(Boolean)
        .join(" ");
    }
    if (live) {
      return [live < records && copy.mixed, priced < records && copy.missingCost]
        .filter(Boolean)
        .join(" ");
    }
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
