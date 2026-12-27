import { names } from "../conversation/partners";
import { usage } from "../i18n/usage";
import { useI18n } from "../i18n/useI18n";
import type { Totals, UsageRecord } from "./totals";

// Older usage can outlive a model in the partner picker.
export function modelName(id: string) {
  return Object.entries(names).find(([model]) => model === id)?.[1] ?? id;
}

export function models(rows: UsageRecord[]) {
  return [...new Set(rows.map((row) => modelName(row.model)))].join(" + ");
}

const legacy = ["cost", "sessions", "replies", "tokens"] as const;
const live = ["cost", "sessions", "activeMs", "videoMs"] as const;
const reviews = ["cost", "sessions", "requests", "tokens"] as const;
const mixed = [...live, "requests", "tokens"] as const;
export function metrics(stats: Totals) {
  if (stats.live) return stats.requests ? mixed : live;
  return stats.reviews ? reviews : legacy;
}
export type Metric = ReturnType<typeof metrics>[number];

export function useMetrics() {
  const { format, language, timing } = useI18n();
  const copy = usage[language];

  function reading(stats: Totals, metric: Metric) {
    if (metric === "tokens" && !stats.requests) return format.number(0);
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
      return [priced < records && copy.unknownCharges, counted < requests && copy.unknownTokens]
        .filter(Boolean)
        .join(" ");
    }
    if (live) {
      return priced < records ? copy.unknownCharges : "";
    }
    if (priced === counted) {
      if (priced === replies) return "";
      if (!priced) return copy.missing;
      return copy.coverage(priced, replies);
    }
    const cost = priced === 0 ? copy.noCost : copy.priced(priced, replies);
    return counted === replies ? cost : `${cost} ${copy.counted(counted, replies)}`;
  }

  return { format, copy, reading, coverage, unavailable: timing.missing };
}
