import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { format } from "../i18n/format";
import { modelName, reading } from "./metrics";
import { groupBy, type Report, type Totals, totals, type UsageRecord } from "./totals";

const kinds = {
  opening: "Opening",
  answer: "Answer",
  feedback: "Feedback",
  test: "Voice test",
};

function TokenDetails({ stats }: { stats: Totals }) {
  if (stats.tokens === null) return null;
  const { input, output, audioInput, audioOutput, cached } = stats.counts;
  return (
    <table>
      <caption className="sr-only">Reported tokens</caption>
      <thead>
        <tr>
          <th>Tokens</th>
          <th>Text</th>
          <th>Audio</th>
          <th>Total</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">Input</th>
          <td>{format.number(input - audioInput)}</td>
          <td>{format.number(audioInput)}</td>
          <td>{format.number(input)}</td>
        </tr>
        <tr>
          <th scope="row">Output</th>
          <td>{format.number(output - audioOutput)}</td>
          <td>{format.number(audioOutput)}</td>
          <td>{format.number(output)}</td>
        </tr>
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={4} className="hint">
            Input includes {format.number(cached)} cached tokens.
            {stats.counted < stats.replies && " Some replies have no token counts."}
          </td>
        </tr>
      </tfoot>
    </table>
  );
}

function Values({ stats }: { stats: Totals }) {
  return (
    <>
      <td>{reading(stats, "replies")}</td>
      <td>{reading(stats, "tokens")}</td>
      <td>{reading(stats, "cost")}</td>
    </>
  );
}

export function Breakdown({ report }: { report: Report }) {
  const { stats, rows, models } = report;
  const cost = stats.priced === stats.replies ? stats.cost : null;
  return (
    <>
      <details className="usage-more">
        <summary>Activity and token details</summary>
        <dl className="usage-averages">
          <div>
            <dt>Answer time</dt>
            <dd>
              <bdi dir="ltr">{format.duration(stats.durationMs)}</bdi>
            </dd>
          </div>
          <div>
            <dt>Cost per session</dt>
            <dd>{cost !== null ? format.dollars(cost / stats.sessions) : "Unavailable"}</dd>
          </div>
          <div>
            <dt>Cost per reply</dt>
            <dd>{cost !== null ? format.dollars(cost / stats.replies) : "Unavailable"}</dd>
          </div>
        </dl>
        <table>
          <caption className="sr-only">By activity</caption>
          <thead>
            <tr>
              <th>Activity</th>
              <th>Replies</th>
              <th>Tokens</th>
              <th>Est. cost</th>
            </tr>
          </thead>
          <tbody>
            {Array.from(
              groupBy(rows, (row) => row.kind),
              ([kind, group]) => (
                <tr key={kind}>
                  <th scope="row">{kinds[kind]}</th>
                  <Values stats={totals(group)} />
                </tr>
              ),
            )}
          </tbody>
        </table>
        <TokenDetails stats={stats} />
      </details>
      {models.length > 1 && (
        <table className="usage-models">
          <caption>By model</caption>
          <thead>
            <tr>
              <th>Model</th>
              <th>Sessions</th>
              <th>Replies</th>
              <th>Tokens</th>
              <th>Est. cost</th>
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

function Replies({ rows }: { rows: UsageRecord[] }) {
  const firstAnswer = rows.findIndex((row) => row.kind === "answer");
  return (
    <table>
      <caption className="sr-only">Session replies</caption>
      <thead>
        <tr>
          <th>Reply</th>
          <th>Answer time</th>
          <th>Input</th>
          <th>Output</th>
          <th>Est. cost</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ id, kind, durationMs, tokens, costUsd }, index) => (
          <tr key={id}>
            <th scope="row">
              {kind === "answer" ? `Answer ${format.number(index - firstAnswer + 1)}` : kinds[kind]}
            </th>
            <td>
              <bdi dir="ltr">{kind === "answer" ? format.duration(durationMs) : "—"}</bdi>
            </td>
            <td>{tokens ? format.number(tokens.input) : "—"}</td>
            <td>{tokens ? format.number(tokens.output) : "—"}</td>
            <td>{costUsd === null ? "Unavailable" : format.dollars(costUsd)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Sessions({ sessions }: Pick<Report, "sessions">) {
  const [limit, show] = useState(10);
  return (
    <section className="usage-sessions" aria-label="By session">
      <h2>By session</h2>
      {sessions.slice(0, limit).map(({ id, first, replies, stats }) => (
        <details key={id}>
          <summary>
            <span>
              <bdi>{format.stamp(first.createdMs)}</bdi>
              <small className="hint block" dir="auto">
                {first.kind === "test"
                  ? "Voice test"
                  : stats.replies === 1
                    ? "1 reply"
                    : `${format.number(stats.replies)} replies`}
                {" · "}
                <bdi>{modelName(first.model)}</bdi>
                {stats.tokens !== null && stats.counted === stats.replies && (
                  <>
                    {" · "}
                    <bdi>
                      {stats.tokens === 1 ? "1 token" : `${format.number(stats.tokens)} tokens`}
                    </bdi>
                  </>
                )}
              </small>
            </span>
            <bdi>{reading(stats, "cost")}</bdi>
            <ChevronDown />
          </summary>
          <Replies rows={replies} />
          <TokenDetails stats={stats} />
        </details>
      ))}
      {limit < sessions.length && (
        <button className="link" type="button" onClick={() => show(limit + 10)}>
          Show more sessions
        </button>
      )}
    </section>
  );
}
