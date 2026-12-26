import { Statistics } from "../ui/Statistics";
import { modelName, useMetrics } from "./metrics";
import { groupBy, type Report, type Totals, totals } from "./totals";

export function TokenDetails({ stats }: { stats: Totals }) {
  const { copy, format } = useMetrics();
  if (stats.tokens === null) return null;
  const { input, output, audioInput, audioOutput, cached, cacheWrite } = stats.counts;
  // Responses aggregates media into the input count without a modality breakdown.
  const split = !stats.reviews;
  return (
    <table>
      <caption className="sr-only">{copy.reported}</caption>
      <thead>
        <tr>
          <th>{copy.metrics.tokens}</th>
          {split && <th>{copy.text}</th>}
          {split && <th>{copy.audio}</th>}
          <th>{copy.total}</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">{copy.input}</th>
          {split && <td>{format.number(input - audioInput)}</td>}
          {split && <td>{format.number(audioInput)}</td>}
          <td>{format.number(input)}</td>
        </tr>
        <tr>
          <th scope="row">{copy.output}</th>
          {split && <td>{format.number(output - audioOutput)}</td>}
          {split && <td>{format.number(audioOutput)}</td>}
          <td>{format.number(output)}</td>
        </tr>
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={split ? 4 : 2} className="hint">
            {copy.cached(format.number(cached))}{" "}
            {cacheWrite > 0 && copy.cacheWrites(format.number(cacheWrite))}{" "}
            {stats.counted < stats.requests && (split ? copy.missingCounts : copy.unknownTokens)}
          </td>
        </tr>
      </tfoot>
    </table>
  );
}

function Values({ stats }: { stats: Totals }) {
  const { reading, format } = useMetrics();
  const counts = [];
  const units = [];
  if (stats.live) {
    counts.push(format.number(stats.live));
    units.push(reading(stats, "activeMs"));
  }
  if (stats.requests) {
    counts.push(reading(stats, "requests"));
    units.push(reading(stats, "tokens"));
  }
  return (
    <>
      <td>
        <bdi>{counts.join(" / ")}</bdi>
      </td>
      <td>
        <bdi>{units.join(" / ")}</bdi>
      </td>
      <td>{reading(stats, "cost")}</td>
    </>
  );
}

export function Breakdown({ report }: { report: Report }) {
  const { copy, format, reading, unavailable } = useMetrics();
  const { stats, rows, models } = report;
  const cost = stats.priced === stats.records ? stats.cost : null;
  const live = stats.live > 0;
  const activity = live
    ? stats.requests
      ? copy.quantity
      : copy.calls
    : stats.reviews
      ? copy.metrics.requests
      : copy.metrics.replies;
  const units = live ? (stats.requests ? copy.units : copy.metrics.activeMs) : copy.metrics.tokens;
  return (
    <>
      <h2>{copy.activityByModel}</h2>
      <Statistics
        items={[
          live
            ? [copy.microphone, format.duration(stats.durationMs)]
            : stats.reviews
              ? [copy.metrics.requests, format.number(stats.requests)]
              : [copy.duration, format.duration(stats.durationMs)],
          [copy.perSession, cost !== null ? format.dollars(cost / stats.sessions) : unavailable],
          live
            ? [copy.calls, format.number(stats.live)]
            : [
                stats.reviews ? copy.perRequest : copy.perReply,
                cost !== null ? format.dollars(cost / stats.requests) : unavailable,
              ],
        ]}
      />
      <table>
        <caption className="sr-only">{copy.byActivity}</caption>
        <thead>
          <tr>
            <th>{copy.activity}</th>
            <th>{activity}</th>
            <th>{units}</th>
            <th>{copy.cost}</th>
          </tr>
        </thead>
        <tbody>
          {Array.from(
            groupBy(rows, (row) => row.kind),
            ([kind, group]) => (
              <tr key={kind}>
                <th scope="row">{copy.kinds[kind]}</th>
                <Values stats={totals(group)} />
              </tr>
            ),
          )}
        </tbody>
      </table>
      <TokenDetails stats={stats} />
      {models.length > 0 && (
        <table className="usage-models">
          <caption>{copy.byModel}</caption>
          <thead>
            <tr>
              <th>{copy.model}</th>
              <th>{copy.metrics.sessions}</th>
              <th>{activity}</th>
              <th>{units}</th>
              <th>{copy.cost}</th>
            </tr>
          </thead>
          <tbody>
            {models.map(({ id, stats: item }) => (
              <tr key={id}>
                <th scope="row">
                  <bdi>{modelName(id)}</bdi>
                  {!!stats.cost && item.cost !== null && (
                    <span className="usage-share" aria-hidden="true">
                      <span style={{ width: `${(100 * item.cost) / stats.cost}%` }} />
                    </span>
                  )}
                </th>
                <td>{reading(item, "sessions")}</td>
                <Values stats={item} />
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
