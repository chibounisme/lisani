import { Statistics } from "../ui/Statistics";
import { modelName, useMetrics } from "./metrics";
import { TokenDetails } from "./TokenDetails";
import { groupBy, type Report, type Totals, totals } from "./totals";

function UsageValues({ stats }: { stats: Totals }) {
  const { copy, reading } = useMetrics();
  const tokens = stats.tokens === null ? copy.unknownTokens : copy.tokens(stats.tokens);
  return (
    <>
      <td>
        {stats.live > 0 && (
          <div>
            {copy.liveCount(stats.live)} · <bdi dir="ltr">{reading(stats, "activeMs")}</bdi>
          </div>
        )}
        {stats.requests > 0 && (
          <div>
            {copy.requestCount(stats.requests)} ·{" "}
            {stats.counted < stats.requests && stats.tokens !== null
              ? copy.partial(tokens)
              : tokens}
          </div>
        )}
      </td>
      <td>
        <bdi>{reading(stats, "cost")}</bdi>
      </td>
    </>
  );
}

export function Breakdown({
  report,
  range,
  model,
}: {
  report: Pick<Report, "stats" | "rows" | "models">;
  range: string;
  model: string;
}) {
  const { copy, format, reading, unavailable, coverage } = useMetrics();
  const { stats, rows, models } = report;
  const cost = stats.sessions && stats.priced === stats.records ? stats.cost : null;
  const note = coverage(stats);
  return (
    <>
      <div className="grid gap-1">
        <h2>{copy.activityByModel}</h2>
        <p className="hint">
          <bdi>{range}</bdi>
          {model && (
            <>
              {" "}
              · <bdi>{modelName(model)}</bdi>
            </>
          )}
        </p>
      </div>
      <Statistics
        items={[
          [copy.metrics.cost, reading(stats, "cost")],
          [copy.perSession, cost !== null ? format.dollars(cost / stats.sessions) : unavailable],
          stats.live
            ? [copy.microphone, format.duration(stats.durationMs)]
            : [
                stats.reviews ? copy.perRequest : copy.perReply,
                cost !== null ? format.dollars(cost / stats.requests) : unavailable,
              ],
        ]}
      />
      {note && <p className="hint">{note}</p>}
      <table className="usage-models">
        <caption className="sr-only">{copy.byModel}</caption>
        <thead>
          <tr>
            <th>{copy.model}</th>
            <th>{copy.metrics.sessions}</th>
            <th>{copy.units}</th>
            <th>{copy.cost}</th>
          </tr>
        </thead>
        <tbody>
          {models.map(({ id, stats: item }) => (
            <tr key={id}>
              <th scope="row">
                <bdi>{modelName(id)}</bdi>
                {models.length > 1 && !!cost && item.cost !== null && (
                  <span className="usage-share" aria-hidden="true">
                    <span style={{ width: `${(100 * item.cost) / cost}%` }} />
                  </span>
                )}
              </th>
              <td>{reading(item, "sessions")}</td>
              <UsageValues stats={item} />
            </tr>
          ))}
        </tbody>
      </table>
      <table>
        <caption>{copy.byActivity}</caption>
        <thead>
          <tr>
            <th>{copy.activity}</th>
            <th>{copy.units}</th>
            <th>{copy.cost}</th>
          </tr>
        </thead>
        <tbody>
          {Array.from(
            groupBy(rows, (row) => row.kind),
            ([kind, group]) => (
              <tr key={kind}>
                <th scope="row">{copy.kinds[kind]}</th>
                <UsageValues stats={totals(group)} />
              </tr>
            ),
          )}
        </tbody>
      </table>
      <TokenDetails stats={stats} />
    </>
  );
}
