import { useId, useState } from "react";
import { type Metric, useMetrics } from "./metrics";
import type { ChartProps } from "./Trend";

export function Bars({ report, metric, date: picked, pick }: ChartProps & { metric: Metric }) {
  const { copy, reading, format } = useMetrics();
  const { monthly, trend } = report;
  const help = useId();
  const [hover, preview] = useState<number>();
  const latest = trend.findLastIndex((point) => point.stats.records > 0);
  const chosen = trend.findIndex((point) => point.date === picked);
  const selected = chosen < 0 ? latest : chosen;
  const active = hover !== undefined && trend[hover] ? hover : selected;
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
  if (!current || !first || !last) return null;
  return (
    <>
      <span className="usage-cursor" aria-hidden="true">
        <bdi>{date(current.date)}</bdi> ·{" "}
        <strong>
          <bdi>{reading(current.stats, metric)}</bdi>
        </strong>
      </span>
      <div className="usage-chart">
        <span className="sr-only" id={help}>
          {copy.chartHelp}
        </span>
        <div className="usage-scale hint" aria-hidden="true">
          <bdi>{scale(highest)}</bdi>
          <bdi>{format.number(0)}</bdi>
        </div>
        <fieldset
          className="usage-bars"
          aria-label={copy.byPeriod(copy.metrics[metric], monthly)}
          aria-describedby={help}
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
            const value = metric === "tokens" && !point.stats.requests ? 0 : point.stats[metric];
            return (
              <label
                key={point.date}
                data-highlight={active === i || undefined}
                data-selected={picked === point.date || undefined}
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
                    pick(point.date);
                  }}
                  onClick={() => {
                    if (selected === i && picked === undefined) pick(point.date);
                  }}
                />
                <span
                  className={
                    value === null
                      ? "usage-bar missing"
                      : value
                        ? "usage-bar measured"
                        : "usage-bar"
                  }
                  style={{ height: value ? `${(100 * value) / highest}%` : 0 }}
                />
              </label>
            );
          })}
        </fieldset>
        <div className="bar hint" aria-hidden="true">
          <bdi>{date(first.date)}</bdi>
          {last !== first && <bdi>{date(last.date)}</bdi>}
        </div>
      </div>
    </>
  );
}
