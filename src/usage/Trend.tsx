import { useState } from "react";
import { SegmentedControl } from "../ui/SegmentedControl";
import { Statistics } from "../ui/Statistics";
import { type Metric, metrics, useMetrics } from "./metrics";
import type { Report } from "./totals";

export function Trend({ report }: { report: Report }) {
  const { copy, reading, coverage, format } = useMetrics();
  const { stats } = report;
  const [selected, select] = useState<Metric>("cost");
  if (!stats.sessions) return null;
  const options: readonly Metric[] = metrics(stats);
  const metric = options.includes(selected) ? selected : "cost";
  const note = coverage(stats);
  const date = report.monthly ? format.month : format.day;
  const first = report.trend[0];
  const last = report.trend.at(-1);
  return (
    <>
      <Statistics items={options.map((id) => [copy.metrics[id], reading(stats, id)])} />
      {first && last && first !== last && (
        <div className="bar usage-controls">
          <h2>
            <bdi>{date(first.date)}</bdi> – <bdi>{date(last.date)}</bdi>
          </h2>
          <SegmentedControl
            label={copy.chart}
            options={options.map((id) => ({
              id,
              label: id === "cost" ? copy.cost : copy.metrics[id],
            }))}
            value={metric}
            onSelect={select}
          />
        </div>
      )}
      {stats[metric] !== null && (
        <Bars key={report.trend[0]?.date} report={report} metric={metric} />
      )}
      {note && <p className="hint mt-3">{note}</p>}
    </>
  );
}

function Bars({ report, metric }: { report: Report; metric: Metric }) {
  const { copy, reading, format } = useMetrics();
  const { monthly, trend } = report;
  const [picked, pick] = useState<number>();
  const [hover, preview] = useState<number>();
  const latest = trend.findLastIndex((point) => point.stats.records > 0);
  const selected = picked !== undefined && trend[picked] ? picked : latest;
  const active = hover ?? selected;
  const current = trend[active];
  const highest = Math.max(...trend.map((point) => point.stats[metric] ?? 0));
  const scale =
    metric === "cost"
      ? format.dollars
      : metric === "activeMs" || metric === "videoMs"
        ? format.duration
        : format.number;
  const date = monthly ? format.month : format.day;
  const first = trend[0];
  const last = trend.at(-1);
  if (!current || !first || !last || trend.length === 1) return null;
  return (
    <div className="usage-chart">
      <div className="usage-scale hint" aria-hidden="true">
        <bdi>{scale(highest)}</bdi>
        <bdi>{format.number(0)}</bdi>
      </div>
      <fieldset
        className="usage-bars"
        aria-label={copy.byPeriod(copy.metrics[metric], monthly)}
        onPointerLeave={() => preview(undefined)}
        onKeyDown={(event) => {
          // WebKit doesn't follow the mirrored bar order with horizontal arrow keys.
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          if (!event.currentTarget.matches(":dir(rtl)")) return;
          const step = event.key === "ArrowLeft" ? 1 : -1;
          const next = (selected + step + trend.length) % trend.length;
          const radio = event.currentTarget.elements.item(next);
          if (radio instanceof HTMLInputElement) {
            event.preventDefault();
            radio.focus();
            radio.click();
          }
        }}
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
                aria-label={copy.reading(date(point.date), reading(point.stats, metric))}
                checked={selected === i}
                onChange={() => {
                  preview(undefined);
                  pick(i);
                }}
              />
              <span
                className={
                  value === null ? "usage-bar missing" : value ? "usage-bar measured" : "usage-bar"
                }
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
