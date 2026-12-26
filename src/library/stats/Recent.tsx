import type { OpenReview } from "../../records/call";
import { Button } from "../../ui/Button";
import { type Metric, median, positive, type Series } from "./series";
import { useReadings } from "./useReadings";

const words = {
  en: {
    before: "Previous 3",
    latest: "Last 3",
    outOf: (n: string) => `${n} of 3`,
    open: "Compare the last six calls",
  },
  ar: {
    before: "المكالمات الثلاث السابقة",
    latest: "آخر ثلاث مكالمات",
    outOf: (n: string) => `${n} من 3`,
    open: "مقارنة آخر ستّ مكالمات",
  },
};

type Props = {
  points: Series["points"];
  metric: Metric;
  open: OpenReview;
};
export function Recent({ points, metric, open }: Props) {
  const { language, format, reading } = useReadings(metric);
  if (points.length < 6) return;
  const text = words[language];
  const groups = [
    { title: text.before, items: points.slice(3, 6).reverse() },
    { title: text.latest, items: points.slice(0, 3).reverse() },
  ];

  return (
    <details className="recent">
      <summary>{text.open}</summary>
      <div className="compare-periods">
        {groups.map(({ title, items }) => {
          const mid = median(items);
          const n = positive(items);
          return (
            <section key={title}>
              <h3>
                {title}
                <span>{mid === undefined ? text.outOf(format.number(n)) : reading(mid)}</span>
              </h3>
              {items.map(({ call, value, at }) => (
                <Button
                  key={call.id}
                  variant="plain"
                  data-entry={`recent-${call.id}`}
                  onClick={() => open(call.id, at, metric === "ease" ? undefined : metric)}
                >
                  <bdi>{format.stamp(call.createdMs)}</bdi>
                  <span>{reading(value)}</span>
                </Button>
              ))}
            </section>
          );
        })}
      </div>
    </details>
  );
}
