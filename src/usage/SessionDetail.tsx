import { Statistics } from "../ui/Statistics";
import { modelName, models, useMetrics } from "./metrics";
import { TokenDetails } from "./TokenDetails";
import type { Session, UsageRecord } from "./totals";

function Units({ row }: { row: UsageRecord }) {
  const { copy, format, unavailable } = useMetrics();
  if (row.kind === "live")
    return (
      <>
        {copy.microphone} · <bdi dir="ltr">{format.duration(row.durationMs)}</bdi>
      </>
    );
  const { tokens } = row;
  if (!tokens) return unavailable;
  return (
    <>
      <div>{copy.tokens(tokens.input + tokens.output)}</div>
      <div className="hint">
        {copy.input} {format.number(tokens.input)} · {copy.output} {format.number(tokens.output)}
      </div>
    </>
  );
}

function Replies({ rows, stamp }: { rows: UsageRecord[]; stamp: number }) {
  const { copy, format, unavailable } = useMetrics();
  const charges = rows.some((row) => row.kind === "review");
  const heading = format.stamp(stamp);
  let answer = 0;
  return (
    <table>
      <caption>{charges ? copy.sessionCharges : copy.sessionReplies}</caption>
      <thead>
        <tr>
          <th>{charges ? copy.activity : copy.reply}</th>
          <th>{copy.units}</th>
          <th>{copy.cost}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <th scope="row">
              {row.kind === "answer" ? copy.answer(++answer) : copy.kinds[row.kind]}
              {charges && (
                <div className="hint">
                  <bdi>{modelName(row.model)}</bdi>
                </div>
              )}
              {charges && format.stamp(row.createdMs) !== heading && (
                <div className="hint">
                  <bdi>{format.stamp(row.createdMs)}</bdi>
                </div>
              )}
            </th>
            <td>
              {row.kind === "answer" && (
                <div>
                  {copy.duration} · <bdi dir="ltr">{format.duration(row.durationMs)}</bdi>
                </div>
              )}
              <Units row={row} />
            </td>
            <td>
              <bdi>{row.costUsd === null ? unavailable : format.dollars(row.costUsd)}</bdi>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function SessionDetail({ session }: { session: Session }) {
  const { copy, format, reading } = useMetrics();
  const { first, stats, replies } = session;
  const meter = first.metering;
  const items: [string, string][] = [
    [session.filtered ? copy.subtotal : copy.metrics.cost, reading(stats, "cost")],
  ];
  if (stats.live) {
    items.push(
      [copy.metrics.activeMs, format.duration(stats.activeMs)],
      [copy.metrics.videoMs, format.duration(stats.videoMs)],
    );
    if (!stats.reviews)
      items.push([
        stats.answers ? copy.duration : copy.microphone,
        format.duration(stats.durationMs),
      ]);
    if (stats.answers > 0) items.push([copy.answers, format.number(stats.answers)]);
  } else if (stats.reviews) {
    items.push(
      [copy.metrics.requests, reading(stats, "requests")],
      [copy.metrics.tokens, reading(stats, "tokens")],
    );
  }
  return (
    <>
      <div className="grid gap-1">
        <h2>
          {first.kind === "review" ? copy.charges.reviews : copy.kinds[first.kind]} ·{" "}
          <bdi>{format.stamp(first.createdMs)}</bdi>
        </h2>
        {!stats.reviews && (
          <p className="hint">
            <bdi dir="ltr">{models(replies)}</bdi>
          </p>
        )}
        {session.filtered && <p className="hint">{copy.filtered}</p>}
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
      {stats.requests > 0 && <Replies rows={replies} stamp={first.createdMs} />}
      <TokenDetails stats={stats} />
    </>
  );
}
