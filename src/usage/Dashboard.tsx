import { ArrowLeft, ChevronRight, ListFilter, X } from "lucide-react";
import { type ReactNode, type RefObject, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { OpenReview } from "../records/call";
import { Button } from "../ui/Button";
import { SegmentedControl } from "../ui/SegmentedControl";
import { useEscape } from "../ui/useEscape";
import { Breakdown } from "./Breakdown";
import { modelName, useMetrics } from "./metrics";
import { SessionDetail } from "./SessionDetail";
import { Sessions } from "./Sessions";
import { Trend } from "./Trend";
import { periodReport, type Range, ranges, type UsageRecord, usageReport } from "./totals";
import { useLocalDay } from "./useLocalDay";

type Props = {
  records: UsageRecord[];
  panel: RefObject<HTMLDivElement | null>;
  open?: OpenReview;
  children: ReactNode;
};
type Detail = number | "activity";

export function Dashboard({ records, panel, open, children }: Props) {
  const { copy, format } = useMetrics();
  const [range, changeRange] = useState<Range>("week");
  const [filter, choose] = useState("");
  const [date, pick] = useState<number>();
  const [detail, show] = useState<Detail>();
  const back = useRef<HTMLButtonElement>(null);
  const position = useRef<{ button: HTMLButtonElement; scroll: number }>(null);
  const today = useLocalDay();
  const models = useMemo(() => new Set(records.map((row) => row.model)), [records]);
  const model = models.has(filter) ? filter : "";
  const report = useMemo(
    () => usageReport(records, range, model, today),
    [records, range, model, today],
  );
  const visible = useMemo(() => periodReport(report, date), [report, date]);
  const picked =
    visible.date === undefined
      ? undefined
      : (report.monthly ? format.month : format.day)(visible.date);
  const session = visible.sessions.find((item) => item.id === detail);
  const callId = session?.callId;
  const expanded = (detail === "activity" && visible.sessions.length > 0) || !!session;
  function inspect(id: Detail, button: HTMLButtonElement) {
    position.current = { button, scroll: panel.current?.scrollTop ?? 0 };
    flushSync(() => show(id));
    panel.current?.scrollTo(0, 0);
    back.current?.focus({ preventScroll: true });
  }
  function reset() {
    flushSync(() => {
      changeRange("all");
      choose("");
      pick(undefined);
    });
    panel.current
      ?.querySelector<HTMLButtonElement>('.usage-controls [aria-pressed="true"]')
      ?.focus();
  }
  function clearDate() {
    flushSync(() => pick(undefined));
    panel.current?.querySelector<HTMLInputElement>(".usage-bars input:checked")?.focus();
  }
  useEscape(expanded || !!picked, () => (expanded ? show(undefined) : clearDate()));
  useLayoutEffect(() => {
    if (!callId && document.activeElement === document.body)
      back.current?.focus({ preventScroll: true });
  }, [callId]);
  useLayoutEffect(() => {
    if (expanded) return;
    if (detail !== undefined) show(undefined);
    const root = panel.current;
    const saved = position.current;
    if (!root || !saved) return;
    position.current = null;
    root.scrollTop = saved.scroll;
    const opener = saved.button.isConnected ? saved.button : root.querySelector("h1");
    opener?.focus({ preventScroll: true });
    opener?.scrollIntoView({ block: "nearest" });
  }, [expanded, detail, panel]);

  return (
    <>
      {expanded && (
        <div className="usage-detail">
          <div className="bar">
            <Button ref={back} variant="link" onClick={() => show(undefined)}>
              <ArrowLeft /> {copy.back}
            </Button>
            {callId && (
              <Button variant="link" aria-disabled={!open} onClick={() => open?.(callId)}>
                {copy.openReview} <ChevronRight />
              </Button>
            )}
          </div>
          {session ? (
            <SessionDetail session={session} />
          ) : (
            <Breakdown report={visible} range={picked ?? copy.ranges[range]} model={model} />
          )}
        </div>
      )}
      <div hidden={expanded}>
        <div className="usage-overview library-stats">
          <div className="usage-controls">
            <SegmentedControl
              label={copy.dateRange}
              options={ranges.map((id) => ({ id, label: copy.ranges[id] }))}
              value={range}
              onSelect={(next) => {
                pick(undefined);
                changeRange(next);
              }}
            />
            {models.size > 1 && (
              <select
                aria-label={copy.filter}
                value={model}
                onChange={(event) => {
                  pick(undefined);
                  choose(event.target.value);
                }}
              >
                <option value="">{copy.all}</option>
                {Array.from(models, (id) => (
                  <option dir="ltr" key={id} value={id}>
                    {modelName(id)}
                  </option>
                ))}
              </select>
            )}
          </div>
          <Trend report={report} date={visible.date} pick={pick} />
          {report.sessions.length ? (
            <section className="usage-sessions" aria-label={copy.bySession}>
              <div className="bar">
                <div className="actions">
                  <h2 aria-live="polite">
                    {copy.metrics.sessions} <span>{format.number(visible.stats.sessions)}</span>
                  </h2>
                  {picked && (
                    <Button aria-label={copy.clearDate(picked)} variant="quiet" onClick={clearDate}>
                      <bdi>{picked}</bdi> <X />
                    </Button>
                  )}
                </div>
                {!!visible.sessions.length && (
                  <Button
                    variant="link"
                    onClick={(event) => inspect("activity", event.currentTarget)}
                  >
                    {copy.activityByModel}
                    <ChevronRight />
                  </Button>
                )}
              </div>
              {visible.sessions.length ? (
                <Sessions
                  key={range + model + visible.date}
                  sessions={visible.sessions}
                  onOpen={inspect}
                />
              ) : (
                <p className="hint">{copy.noMatches}</p>
              )}
            </section>
          ) : (
            <div className="library-empty">
              <ListFilter />
              <p role="status">{copy.noMatches}</p>
              <Button variant="primary" onClick={reset}>
                {copy.showAll}
              </Button>
            </div>
          )}
        </div>
        {children}
      </div>
    </>
  );
}
