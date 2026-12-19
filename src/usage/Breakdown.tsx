import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { modelName, useMetrics } from "./metrics";
import { groupBy, type Report, type Totals, totals, type UsageRecord } from "./totals";

function TokenDetails({ stats }: { stats: Totals }) {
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
      <details className="usage-more">
        <summary>{live ? copy.liveDetails : copy.details}</summary>
        <dl className="usage-averages">
          <div>
            <dt>{copy.duration}</dt>
            <dd>
              <bdi dir="ltr">{format.duration(stats.durationMs)}</bdi>
            </dd>
          </div>
          <div>
            <dt>{copy.perSession}</dt>
            <dd>{cost !== null ? format.dollars(cost / stats.sessions) : unavailable}</dd>
          </div>
          {live ? (
            <div>
              <dt>{copy.answers}</dt>
              <dd>{format.number(stats.answers)}</dd>
            </div>
          ) : (
            <div>
              <dt>{copy.perReply}</dt>
              <dd>{cost !== null ? format.dollars(cost / stats.replies) : unavailable}</dd>
            </div>
          )}
        </dl>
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
      </details>
      {models.length > 1 && (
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

function Replies({ rows }: { rows: UsageRecord[] }) {
  const { copy, format, unavailable } = useMetrics();
  const firstAnswer = rows.findIndex((row) => row.kind === "answer");
  return (
    <table>
      <caption className="sr-only">{copy.sessionReplies}</caption>
      <thead>
        <tr>
          <th>{copy.reply}</th>
          <th>{copy.duration}</th>
          <th>{copy.input}</th>
          <th>{copy.output}</th>
          <th>{copy.cost}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ id, kind, durationMs, tokens, costUsd }, index) => (
          <tr key={id}>
            <th scope="row">
              {kind === "answer"
                ? copy.answer(format.number(index - firstAnswer + 1))
                : copy.kinds[kind]}
            </th>
            <td>
              <bdi dir="ltr">{kind === "answer" ? format.duration(durationMs) : "—"}</bdi>
            </td>
            <td>{tokens ? format.number(tokens.input) : "—"}</td>
            <td>{tokens ? format.number(tokens.output) : "—"}</td>
            <td>{costUsd === null ? unavailable : format.dollars(costUsd)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Sessions({ sessions }: Pick<Report, "sessions">) {
  const { copy, format, reading } = useMetrics();
  const [limit, show] = useState(10);
  return (
    <section className="usage-sessions" aria-label={copy.bySession}>
      <h2>{copy.bySession}</h2>
      {sessions.slice(0, limit).map(({ id, first, replies, stats }) => (
        <details key={id}>
          <summary>
            <span>
              <bdi>{format.stamp(first.createdMs)}</bdi>
              <small className="hint block" dir="auto">
                {first.kind === "test" || first.kind === "live"
                  ? copy.kinds[first.kind]
                  : copy.replies(stats.replies)}
                {" · "}
                <bdi>{modelName(first.model)}</bdi>
                {stats.tokens !== null && stats.counted === stats.replies && (
                  <>
                    {" · "}
                    <bdi>{copy.tokens(stats.tokens)}</bdi>
                  </>
                )}
              </small>
            </span>
            <bdi>{reading(stats, "cost")}</bdi>
            <ChevronDown />
          </summary>
          {stats.live ? (
            <dl className="usage-averages">
              <div>
                <dt>{copy.metrics.activeMs}</dt>
                <dd dir="ltr">{format.duration(stats.activeMs)}</dd>
              </div>
              <div>
                <dt>{copy.metrics.videoMs}</dt>
                <dd dir="ltr">{format.duration(stats.videoMs)}</dd>
              </div>
              <div>
                <dt>{copy.duration}</dt>
                <dd dir="ltr">{format.duration(stats.durationMs)}</dd>
              </div>
            </dl>
          ) : (
            <Replies rows={replies} />
          )}
          <TokenDetails stats={stats} />
        </details>
      ))}
      {limit < sessions.length && (
        <button className="link" type="button" onClick={() => show(limit + 10)}>
          {copy.more}
        </button>
      )}
    </section>
  );
}
