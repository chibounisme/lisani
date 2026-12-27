import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { spokenTag } from "../../conversation/spokenLanguage";
import type { OpenReview } from "../../records/call";
import { reviewerName } from "../../records/call";
import { Button } from "../../ui/Button";
import { Bookmarks } from "./Bookmarks";
import { Recent } from "./Recent";
import { type Group, type Metric, reviewerKey } from "./series";
import { useReadings } from "./useReadings";

type Props = {
  group: Group;
  metric: Metric;
  open: OpenReview;
  selected?: string;
  changeReviewer: (key: string) => void;
};

export function Comparison({ group, metric, open, selected, changeReviewer }: Props) {
  const { format, copy, reading, headline, method } = useReadings(metric);
  const [expanded, expand] = useState(false);
  const series = group.series[metric];
  const { choices } = series;
  const { points, reviewer } = choices?.find((s) => reviewerKey(s.reviewer) === selected) ?? series;
  const count = points.length;
  const source = reviewer
    ? reviewerName(reviewer.model)
    : metric === "ease"
      ? copy.personal
      : metric === "pace"
        ? copy.estimate
        : copy.measured;

  const comparison =
    metric === "goal" || metric === "clarity"
      ? points.find((p) => p.value !== points[0]?.value)
      : undefined;
  const visible = expanded
    ? [...points].reverse()
    : comparison && points[0]
      ? [comparison, points[0]]
      : points.slice(0, 2).reverse();
  return (
    <section className="library-comparison">
      <div>
        <h2 aria-live="polite">{headline(points)}</h2>
        {count === 0 ? (
          <p>{copy.missing[metric]}</p>
        ) : (
          <p className="comparison-source">
            {reviewer && choices && choices.length > 1 ? (
              <select
                dir="ltr"
                aria-label={copy.reviewer}
                value={reviewerKey(reviewer)}
                onChange={(e) => changeReviewer(e.target.value)}
              >
                {choices.map(({ reviewer: item }) => {
                  const versions = choices.some(
                    ({ reviewer: other }) =>
                      other.model === item.model && other.version !== item.version,
                  );
                  const name = reviewerName(item.model);
                  return (
                    <option key={reviewerKey(item)} value={reviewerKey(item)}>
                      {versions ? copy.reviewerVersion(name, format.number(item.version)) : name}
                    </option>
                  );
                })}
              </select>
            ) : (
              <bdi>{source}</bdi>
            )}
            <span>{copy.coverage(count, group.count)}</span>
          </p>
        )}
      </div>
      {count > 0 && (
        <div className="library-examples">
          <h3>{copy.examples}</h3>
          <ol>
            {visible.map(({ call, at, value }) => (
              <li key={call.id}>
                <Button
                  variant="plain"
                  data-entry={`call-${call.id}`}
                  onClick={() => open(call.id, at, metric === "ease" ? undefined : metric)}
                >
                  <span>
                    {call.id === points[0]?.call.id
                      ? copy.latest
                      : call.id === points[1]?.call.id
                        ? copy.previous
                        : expanded
                          ? null
                          : copy.earlier}
                    <bdi>{format.stamp(call.createdMs)}</bdi>
                  </span>
                  <strong>{reading(value)}</strong>
                  {metric !== "ease" && call.excerpts?.[metric] && (
                    <bdi
                      className="example-quote"
                      lang={spokenTag(call.language, call.excerpts[metric])}
                    >
                      {copy.quote(call.excerpts[metric])}
                    </bdi>
                  )}
                  <span>
                    {metric === "delivery" && call.delivery && (
                      <small>{copy.span(format.duration(call.delivery.spanMs))}</small>
                    )}
                    {metric === "pace" && call.delivery?.pace && (
                      <small>{copy.span(format.duration(call.delivery.pace.spanMs))}</small>
                    )}
                    {at !== undefined && <bdi>{copy.jump(format.duration(at))}</bdi>}
                    <ArrowRight aria-hidden="true" />
                  </span>
                </Button>
              </li>
            ))}
          </ol>
          {count > 2 && (
            <Button variant="link" aria-expanded={expanded} onClick={() => expand(!expanded)}>
              {expanded ? copy.less : copy.more}
            </Button>
          )}
        </div>
      )}
      <Recent points={points} metric={metric} open={open} />
      {metric === "ease" && <Bookmarks calls={group.bookmarks} open={open} />}
      <details>
        <summary>{copy.why}</summary>
        <p>{copy.rules}</p>
        <p>{method}</p>
      </details>
    </section>
  );
}
