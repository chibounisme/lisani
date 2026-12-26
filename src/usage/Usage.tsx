import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ArrowLeft, ChartColumn, ChartPie, ListFilter, Trash2 } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ProviderLink } from "../conversation/ProviderLink";
import { explain as nativeError } from "../desktop";
import { usage } from "../i18n/usage";
import { useI18n } from "../i18n/useI18n";
import { Button } from "../ui/Button";
import { ConfirmDelete } from "../ui/ConfirmDelete";
import { useNotice } from "../ui/Notices";
import { PageHeader } from "../ui/PageHeader";
import { SegmentedControl } from "../ui/SegmentedControl";
import { useEscape } from "../ui/useEscape";
import { Breakdown } from "./Breakdown";
import { modelName } from "./metrics";
import { SessionDetail, Sessions } from "./Sessions";
import { Trend } from "./Trend";
import { type Range, ranges, type UsageRecord, usageReport } from "./totals";

function Dashboard({ records, cleared }: { records: UsageRecord[]; cleared: () => void }) {
  const { language } = useI18n();
  const copy = usage[language];
  const [range, changeRange] = useState<Range>("week");
  const [model, choose] = useState("");
  const [detail, show] = useState<number | "activity">();
  const back = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const report = usageReport(records, range, model, Date.now());
  const session = report.sessions.find((item) => item.id === detail);
  const models = new Set(records.map((row) => row.model));
  const open = (id: number | "activity", button: HTMLButtonElement) => {
    opener.current = button;
    show(id);
  };
  useEscape(detail !== undefined, () => show(undefined));
  useLayoutEffect(() => {
    if (detail !== undefined) back.current?.focus();
    else opener.current?.focus();
  }, [detail]);

  return (
    <>
      {detail !== undefined && (
        <div className="usage-detail">
          <div className="actions">
            <Button ref={back} variant="link" onClick={() => show(undefined)}>
              <ArrowLeft /> {copy.back}
            </Button>
          </div>
          {session ? <SessionDetail session={session} /> : <Breakdown report={report} />}
        </div>
      )}
      <div hidden={detail !== undefined}>
        <div className="usage-overview">
          <div className="bar usage-controls">
            <SegmentedControl
              label={copy.dateRange}
              options={ranges.map((id) => ({ id, label: copy.ranges[id] }))}
              value={range}
              onSelect={changeRange}
            />
            {models.size > 1 && (
              <select
                aria-label={copy.filter}
                value={model}
                onChange={(event) => choose(event.target.value)}
              >
                <option value="">{copy.all}</option>
                {Array.from(models, (id) => (
                  <option key={id} value={id}>
                    {modelName(id)}
                  </option>
                ))}
              </select>
            )}
          </div>
          <Trend report={report} />
          {report.sessions.length ? (
            <Sessions key={range + model} sessions={report.sessions} onOpen={open} />
          ) : (
            <div className="usage-empty">
              <ListFilter />
              <p role="status">{copy.noMatches}</p>
              <Button
                variant="primary"
                onClick={() => {
                  changeRange("all");
                  choose("");
                }}
              >
                {copy.showAll}
              </Button>
            </div>
          )}
          <footer className="bar flex-wrap">
            {!!report.sessions.length && (
              <Button variant="link" onClick={(event) => open("activity", event.currentTarget)}>
                <ChartColumn /> {copy.activityByModel}
              </Button>
            )}
            <ClearUsage cleared={cleared} />
          </footer>
          {report.stats.priced > 0 && (!!report.stats.live || !report.stats.reviews) && (
            <p className="hint">{report.stats.live ? copy.liveEstimate : copy.estimate}</p>
          )}
        </div>
      </div>
    </>
  );
}

// A speaker can leave and reopen Usage before SQLite finishes clearing the table.
let clearing: Promise<void> | undefined;

type Removal = { phase: "confirm"; error?: string } | { phase: "busy" };

function ClearUsage({ cleared }: { cleared: () => void }) {
  const { language, explain } = useI18n();
  const copy = usage[language];
  const opener = useRef<HTMLButtonElement>(null);
  const [removal, set] = useState<Removal>();
  const notify = useNotice();

  function close() {
    flushSync(() => set(undefined));
    opener.current?.focus();
  }

  async function remove() {
    set({ phase: "busy" });
    try {
      await invoke("clear_usage", { confirmed: true });
      cleared();
    } catch (cause) {
      const error = nativeError(cause);
      set({ phase: "confirm", error });
      if (!opener.current) notify({ id: "usage", message: error, error: true });
    } finally {
      clearing = undefined;
    }
  }

  return (
    <>
      <Button
        variant="link"
        className="text-danger"
        ref={opener}
        onClick={() => set({ phase: "confirm" })}
      >
        <Trash2 /> {copy.clear}
      </Button>
      {removal && (
        <ConfirmDelete
          title={copy.clearTitle}
          label={copy.delete}
          busy={removal.phase === "busy"}
          error={removal.phase === "confirm" && removal.error ? explain(removal.error) : undefined}
          cancel={close}
          confirm={() => {
            clearing ??= remove();
          }}
        >
          {copy.warning}
        </ConfirmDelete>
      )}
    </>
  );
}

type Result = { records: UsageRecord[] } | { error: string };

export function Usage() {
  const { language, pages, explain } = useI18n();
  const copy = usage[language];
  const [result, set] = useState<Result>();
  const retry = useRef<() => void>(() => {});
  const generation = useRef(0);
  const empty = useRef<HTMLHeadingElement>(null);
  const notify = useNotice();
  useEffect(() => {
    let current = true;
    async function load() {
      if (!current) return;
      const request = ++generation.current;
      try {
        if (clearing) await clearing;
        if (!current) return;
        const records = await invoke<UsageRecord[]>("list_usage");
        if (current && request === generation.current) set({ records });
      } catch (error) {
        if (current && request === generation.current) set({ error: nativeError(error) });
      }
    }
    retry.current = () => {
      set(undefined);
      void load();
    };
    const stop = isTauri() ? listen("usage-changed", load) : undefined;
    if (stop) void stop.then(load, load);
    else void load();
    return () => {
      current = false;
      void stop?.then(
        (unlisten) => unlisten(),
        () => {},
      );
    };
  }, []);
  function cleared() {
    generation.current++;
    flushSync(() => set({ records: [] }));
    empty.current?.focus();
    notify({ id: "usage", message: (language) => usage[language].cleared });
  }
  return (
    <>
      <div className="bar usage-header">
        <PageHeader title={pages.usage} />
        {(!result || "error" in result || result.records.length > 0) && (
          <ProviderLink page="openaiUsage">{copy.openai}</ProviderLink>
        )}
      </div>
      <div className="usage">
        {!result ? (
          <p role="status">{copy.loading}</p>
        ) : "error" in result ? (
          <div className="actions">
            <p role="alert">{explain(result.error)}</p>
            <Button onClick={() => retry.current()}>{copy.retry}</Button>
            <ClearUsage cleared={cleared} />
          </div>
        ) : result.records.length ? (
          <Dashboard records={result.records} cleared={cleared} />
        ) : (
          <div className="usage-empty">
            <ChartPie />
            <h2 tabIndex={-1} ref={empty}>
              {copy.empty}
            </h2>
            <p className="hint">{copy.emptyHint}</p>
            <ProviderLink page="openaiUsage">{copy.openai}</ProviderLink>
          </div>
        )}
      </div>
    </>
  );
}
