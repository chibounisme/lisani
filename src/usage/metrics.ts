import { models, names } from "../conversation/partners";
import { format } from "../i18n/format";
import type { Totals } from "./totals";

// Older usage can outlive a model in the partner picker.
export function modelName(id: string) {
  const known = models.find((model) => model === id);
  return known ? names[known] : id;
}

export const metrics = [
  { id: "cost", label: "Estimated cost" },
  { id: "sessions", label: "Sessions" },
  { id: "replies", label: "Replies" },
  { id: "tokens", label: "Tokens" },
] as const;
export type Metric = (typeof metrics)[number]["id"];

export function reading(stats: Totals, metric: Metric) {
  const value = stats[metric];
  if (value === null) return "Unavailable";
  const partial =
    (metric === "cost" && stats.priced < stats.replies) ||
    (metric === "tokens" && stats.counted < stats.replies);
  const text = metric === "cost" ? format.dollars(value) : format.number(value);
  return partial ? `${text} (partial)` : text;
}

export function coverage({ priced, counted, replies }: Totals) {
  const total = format.number(replies);
  if (priced === counted) {
    if (priced === replies) return "";
    if (!priced) return "Cost and token counts are unavailable for these replies.";
    return `Cost and token totals cover ${format.number(priced)} of ${total} replies.`;
  }
  const cost =
    priced === 0
      ? "Cost estimates are unavailable."
      : `Cost estimates cover ${format.number(priced)} of ${total} replies.`;
  return counted === replies
    ? cost
    : `${cost} Token totals cover ${format.number(counted)} of ${total} replies.`;
}
