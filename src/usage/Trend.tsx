import { useState } from "react";
import { ProviderLink } from "../conversation/ProviderLink";
import { Bars } from "./Bars";
import { type Metric, metrics, useMetrics } from "./metrics";
import type { Report, Totals } from "./totals";

function Estimates({ stats }: { stats: Totals }) {
  const { copy } = useMetrics();
  return (
    <details className="usage-notes">
      <summary>{copy.about}</summary>
      <p>{copy.local}</p>
      {stats.live > 0 && <p>{copy.liveEstimate}</p>}
      {stats.reviews > 0 && <p>{copy.reviewCosts}</p>}
      {stats.replies > 0 && <p>{copy.estimate}</p>}
      {stats.live > 0 && stats.replies > 0 && <p>{copy.mixed}</p>}
      <ProviderLink page="openaiPricing">{copy.pricing}</ProviderLink>
    </details>
  );
}

function Spend({ report }: { report: Report }) {
  const { copy, reading } = useMetrics();
  const { stats, charges } = report;
  return (
    <dl className="usage-summary">
      <div className="usage-spend">
        <dt>{copy.metrics.cost}</dt>
        <dd>
          <bdi>{reading(stats, "cost")}</bdi>
        </dd>
      </div>
      {charges.length > 1
        ? charges.map(({ id, stats: part }) => (
            <div key={id}>
              <dt>{copy.charges[id]}</dt>
              <dd>
                <bdi>{reading(part, "cost")}</bdi>
              </dd>
            </div>
          ))
        : metrics(stats)
            .slice(2)
            .map((key) => (
              <div key={key}>
                <dt>{copy.metrics[key]}</dt>
                <dd>
                  <bdi>{reading(stats, key)}</bdi>
                </dd>
              </div>
            ))}
    </dl>
  );
}

export type ChartProps = { report: Report; date?: number; pick: (date: number) => void };

export function Trend({ report, date, pick }: ChartProps) {
  const { copy, coverage } = useMetrics();
  const { stats } = report;
  const [selected, select] = useState<Metric>("cost");
  if (!stats.sessions) return null;
  const options: readonly Metric[] = metrics(stats);
  const metric = options.includes(selected) ? selected : "cost";
  const note = coverage(stats);
  return (
    <div>
      <div className="usage-trend">
        <Spend report={report} />
        <div className="usage-plot">
          <select
            aria-label={copy.chart}
            value={metric}
            onChange={(event) => {
              const option = options.find((id) => id === event.target.value);
              if (option) select(option);
            }}
          >
            {options.map((id) => (
              <option key={id} value={id}>
                {copy.byPeriod(copy.metrics[id], report.monthly)}
              </option>
            ))}
          </select>
          {stats[metric] === null ? (
            <p className="hint">{metric === "tokens" ? copy.unknownTokens : copy.noCost}</p>
          ) : (
            <Bars
              key={report.trend[0]?.date}
              report={report}
              metric={metric}
              date={date}
              pick={pick}
            />
          )}
        </div>
      </div>
      {note && <p className="hint mt-3">{note}</p>}
      <Estimates stats={stats} />
    </div>
  );
}
