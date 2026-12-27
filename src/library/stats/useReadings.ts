import { useI18n } from "../../i18n/useI18n";
import { statsCopy } from "./messages";
import { type Metric, median, positive, type Reading, type Series } from "./series";

export function useReadings(metric: Metric) {
  const { language, format } = useI18n();
  const copy = statsCopy[language];
  function reading(value: Reading) {
    if (typeof value === "number")
      return metric === "pace"
        ? copy.words(format.count(Math.round(value)))
        : copy.unit(format.decimal(value));
    if (value === "easy" || value === "mixed" || value === "hard") return copy.ease[value];
    return (metric === "clarity" ? copy.clarity : copy.goal)[value];
  }
  function headline(points: Series["points"]) {
    if (!points.length) return copy.none;
    if (points.length === 1) return copy.single;
    if (metric !== "pace" && metric !== "delivery")
      return copy.insight[metric](positive(points), points.length);
    const middle = median(points);
    if (middle === undefined) return copy.none;
    return metric === "pace"
      ? copy.insight.pace(format.count(Math.round(middle)))
      : copy.insight.delivery(format.decimal(middle));
  }
  const method = {
    delivery: copy.calculation,
    pace: copy.paceRule,
    ease: copy.own,
    goal: copy.reviews,
    clarity: copy.reviews,
  }[metric];
  return { format, copy, reading, headline, method };
}
