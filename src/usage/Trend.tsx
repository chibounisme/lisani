import { useState } from "react";
import { format } from "../i18n/format";
import { coverage, type Metric, metrics, reading } from "./metrics";
import type { Report } from "./totals";

export function Trend({ report }: { report: Report }) {
  const { stats } = report;
  const [metric, select] = useState<Metric>("cost");
  if (!stats.sessions) return null;
  const note = coverage(stats);
  return (
    <>
      <fieldset className="usage-metrics" aria-label="Chart metric">
        {metrics.map(({ id, label }) => (
          <button type="button" key={id} aria-pressed={id === metric} onClick={() => select(id)}>
            {label}
            <bdi>{reading(stats, id)}</bdi>
          </button>
        ))}
      </fieldset>
      {stats[metric] !== null && (
        <Bars key={report.trend[0]?.date} report={report} metric={metric} />
      )}
      {note && <p className="hint mt-3">{note}</p>}
    </>
  );
}

function Bars({ report, metric }: { report: Report; metric: Metric }) {
  const { monthly, trend } = report;
  const [picked, pick] = useState<number>();
  const [hover, preview] = useState<number>();
  const latest = trend.findLastIndex((point) => point.stats.replies > 0);
  const selected = picked !== undefined && trend[picked] ? picked : latest;
  const active = hover ?? selected;
  const current = trend[active];
  const highest = Math.max(...trend.map((point) => point.stats[metric] ?? 0));
  const date = monthly ? format.month : format.day;
  const label = metrics.find((item) => item.id === metric)?.label;
  const first = trend[0];
  const last = trend.at(-1);
  if (!current || !first || !last || trend.length === 1) return null;
  return (
    <div className="usage-chart">
      <div className="usage-scale hint" aria-hidden="true">
        <bdi>{metric === "cost" ? format.dollars(highest) : format.number(highest)}</bdi>
        <bdi>{format.number(0)}</bdi>
      </div>
      <fieldset
        className="usage-bars"
        aria-label={`${label} by ${monthly ? "month" : "day"}`}
        onPointerLeave={() => preview(undefined)}
      >
        {trend.map((point, i) => {
          const value = point.stats[metric];
          return (
            <label
              key={point.date}
              data-highlight={active === i || undefined}
              onPointerEnter={() => preview(i)}
            >
              <input
                type="radio"
                name="usage-date"
                className="sr-only"
                aria-label={`${date(point.date)}, ${reading(point.stats, metric)}`}
                checked={selected === i}
                onChange={() => {
                  preview(undefined);
                  pick(i);
                }}
              />
              <span
                className={value === null ? "missing" : value ? "measured" : undefined}
                style={{ height: value ? `${(100 * value) / highest}%` : 0 }}
              />
            </label>
          );
        })}
      </fieldset>
      <div className="bar hint" aria-hidden="true">
        <bdi>{date(first.date)}</bdi>
        <strong>
          <bdi>{date(current.date)}</bdi> · <bdi>{reading(current.stats, metric)}</bdi>
        </strong>
        <bdi>{date(last.date)}</bdi>
      </div>
    </div>
  );
}
