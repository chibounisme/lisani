import { AudioLines } from "lucide-react";
import { useState } from "react";
import { useI18n } from "../i18n/useI18n";
import { Button } from "../ui/Button";
import { ListRow } from "../ui/ListRow";
import { Statistics } from "../ui/Statistics";
import { TokenDetails } from "./Breakdown";
import { modelName, useMetrics } from "./metrics";
import type { Report, UsageRecord } from "./totals";

function models(rows: UsageRecord[]) {
  return [...new Set(rows.map((row) => modelName(row.model)))].join(" + ");
}

function Replies({ rows }: { rows: UsageRecord[] }) {
  const { copy, format, unavailable } = useMetrics();
  const firstAnswer = rows.findIndex((row) => row.kind === "answer");
  const charges = rows.some((row) => row.kind === "review");
  const dates = new Set(rows.map((row) => new Date(row.createdMs).toDateString()));
  return (
    <table>
      <caption className={charges ? "text-section" : "sr-only"}>
        {charges ? copy.sessionCharges : copy.sessionReplies}
      </caption>
      <thead>
        <tr>
          <th>{charges ? copy.activity : copy.reply}</th>
          <th>{charges ? copy.microphone : copy.duration}</th>
          <th>{copy.input}</th>
          <th>{copy.output}</th>
          <th>{copy.cost}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ id, kind, model, durationMs, tokens, costUsd, createdMs }, index) => (
          <tr key={id}>
            <th scope="row">
              {kind === "answer"
                ? copy.answer(format.number(index - firstAnswer + 1))
                : copy.kinds[kind]}
              {charges && (
                <div className="hint">
                  <bdi>{modelName(model)}</bdi>
                </div>
              )}
              {charges && dates.size > 1 && (
                <div className="hint">
                  <bdi>{format.stamp(createdMs)}</bdi>
                </div>
              )}
            </th>
            <td>
              <bdi dir="ltr">
                {kind === "answer" || kind === "live" ? format.duration(durationMs) : "—"}
              </bdi>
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
  const meter = first.metering;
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
          <bdi>{models(replies)}</bdi>
        </p>
      </div>
      <Statistics items={items} />
      {meter && (
        <p className="hint">
          {meter.reported
            ? copy.reportedTime(
                format.duration(meter.voiceMs),
                meter.videoMs || stats.videoMs ? format.duration(meter.videoMs) : null,
              )
            : copy.estimatedTime}{" "}
          {meter.reported && meter.standbyMs > 0 && copy.standby(format.duration(meter.standbyMs))}
        </p>
      )}
      {!!stats.live && (
        <dl className="settings-group surface m-0">
          {stats.answers > 0 && (
            <div className="setting">
              <dt>{copy.answers}</dt>
              <dd>{format.number(stats.answers)}</dd>
            </div>
          )}
          <div className="setting">
            <dt>{stats.answers ? copy.duration : copy.microphone}</dt>
            <dd dir="ltr">{format.duration(stats.durationMs)}</dd>
          </div>
        </dl>
      )}
      {(!stats.live || stats.reviews > 0) && <Replies rows={replies} />}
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
  const { language } = useI18n();
  return (
    <section className="usage-sessions" aria-label={copy.bySession}>
      <div className="surface row-list">
        {sessions.slice(0, limit).map(({ id, first, stats, replies }) => {
          const kind =
            first.kind === "test" || first.kind === "live" || first.kind === "review"
              ? copy.kinds[first.kind]
              : copy.replies(stats.replies);
          const tokens =
            stats.tokens !== null && stats.counted === stats.requests
              ? copy.tokens(stats.tokens)
              : null;
          const names = models(replies);
          const modelList = language === "ar" ? `\u2066${names}\u2069` : names;
          return (
            <ListRow
              key={id}
              icon={AudioLines}
              title={format.stamp(first.createdMs)}
              detail={[kind, modelList, tokens].filter(Boolean).join(" · ")}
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
