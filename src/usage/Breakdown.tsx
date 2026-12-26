import { Statistics } from "../ui/Statistics";
import { modelName, useMetrics } from "./metrics";
import { groupBy, type Report, type Totals, totals } from "./totals";

export function TokenDetails({ stats }: { stats: Totals }) {
  const { copy, format } = useMetrics();
  if (stats.tokens === null) return null;
  const { input, output, audioInput, audioOutput, cached } = stats.counts;
  return (
    <table>
      <caption className="sr-only">{copy.reported}</caption>
      <thead>
        <tr>
          <th>{copy.metrics.tokens}</th>
          <th>{copy.text}</th>
          <th>{copy.audio}</th>
          <th>{copy.total}</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">{copy.input}</th>
          <td>{format.number(input - audioInput)}</td>
          <td>{format.number(audioInput)}</td>
          <td>{format.number(input)}</td>
        </tr>
        <tr>
          <th scope="row">{copy.output}</th>
          <td>{format.number(output - audioOutput)}</td>
          <td>{format.number(audioOutput)}</td>
          <td>{format.number(output)}</td>
        </tr>
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={4} className="hint">
            {copy.cached(format.number(cached))}{" "}
            {stats.counted < stats.replies && copy.missingCounts}
          </td>
        </tr>
      </tfoot>
    </table>
  );
}

function Values({ stats, live }: { stats: Totals; live: boolean }) {
  const { reading, format } = useMetrics();
  return (
    <>
      <td>{live ? format.number(stats.answers) : reading(stats, "replies")}</td>
      <td>{live ? (stats.live ? reading(stats, "activeMs") : "—") : reading(stats, "tokens")}</td>
      <td>{reading(stats, "cost")}</td>
    </>
  );
}

export function Breakdown({ report }: { report: Report }) {
  const { copy, format, reading, unavailable } = useMetrics();
  const { stats, rows, models } = report;
  const cost = stats.priced === stats.records ? stats.cost : null;
  const live = stats.live > 0;
  const activity = live ? copy.answers : copy.metrics.replies;
  const units = live ? copy.metrics.activeMs : copy.metrics.tokens;
  return (
    <>
      <h2>{copy.activityByModel}</h2>
      <Statistics
        items={[
          [copy.duration, format.duration(stats.durationMs)],
          [copy.perSession, cost !== null ? format.dollars(cost / stats.sessions) : unavailable],
          live
            ? [copy.answers, format.number(stats.answers)]
            : [copy.perReply, cost !== null ? format.dollars(cost / stats.replies) : unavailable],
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
                <Values live={live} stats={totals(group)} />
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
                <Values live={live} stats={item} />
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
