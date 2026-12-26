import { AudioLines } from "lucide-react";
import { useState } from "react";
import { Button } from "../ui/Button";
import { ListRow } from "../ui/ListRow";
import { Statistics } from "../ui/Statistics";
import { TokenDetails } from "./Breakdown";
import { modelName, useMetrics } from "./metrics";
import type { Report, UsageRecord } from "./totals";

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

type Session = Report["sessions"][number];

export function SessionDetail({ session }: { session: Session }) {
  const { copy, format, reading } = useMetrics();
  const { first, stats, replies } = session;
  const items: [string, string][] = [[copy.metrics.cost, reading(stats, "cost")]];
  if (stats.live) {
    items.push(
      [copy.metrics.activeMs, format.duration(stats.activeMs)],
      [copy.metrics.videoMs, format.duration(stats.videoMs)],
    );
  }
  return (
    <>
      <div className="grid gap-1">
        <h2>
          {copy.kinds[first.kind]} · <bdi>{format.stamp(first.createdMs)}</bdi>
        </h2>
        <p className="hint">
          <bdi>{modelName(first.model)}</bdi>
        </p>
      </div>
      <Statistics items={items} />
      {stats.live ? (
        <dl className="settings-group surface m-0">
          <div className="setting">
            <dt>{copy.answers}</dt>
            <dd>{format.number(stats.answers)}</dd>
          </div>
          <div className="setting">
            <dt>{copy.duration}</dt>
            <dd dir="ltr">{format.duration(stats.durationMs)}</dd>
          </div>
        </dl>
      ) : (
        <Replies rows={replies} />
      )}
      <TokenDetails stats={stats} />
    </>
  );
}

export function Sessions({
  sessions,
  onOpen,
}: Pick<Report, "sessions"> & {
  onOpen: (id: number, button: HTMLButtonElement) => void;
}) {
  const { copy, format, reading } = useMetrics();
  const [limit, show] = useState(1);
  return (
    <section className="usage-sessions" aria-label={copy.bySession}>
      <div className="surface row-list">
        {sessions.slice(0, limit).map(({ id, first, stats }) => {
          const kind =
            first.kind === "test" || first.kind === "live"
              ? copy.kinds[first.kind]
              : copy.replies(stats.replies);
          const tokens =
            stats.tokens !== null && stats.counted === stats.replies
              ? copy.tokens(stats.tokens)
              : null;
          return (
            <ListRow
              key={id}
              icon={AudioLines}
              title={format.stamp(first.createdMs)}
              detail={[kind, modelName(first.model), tokens].filter(Boolean).join(" · ")}
              indicators={<bdi>{reading(stats, "cost")}</bdi>}
              onSelect={(button) => onOpen(id, button)}
            />
          );
        })}
      </div>
      {limit < sessions.length && (
        <Button variant="link" onClick={() => show(limit + 10)}>
          {copy.more}
        </Button>
      )}
    </section>
  );
}
