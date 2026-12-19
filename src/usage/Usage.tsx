import { invoke } from "@tauri-apps/api/core";
import { ChartPie, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ProviderLink } from "../conversation/ProviderLink";
import { explain as nativeError } from "../desktop";
import { usage } from "../i18n/usage";
import { useI18n } from "../i18n/useI18n";
import { ConfirmDelete } from "../ui/ConfirmDelete";
import { useNotice } from "../ui/Notices";
import { PageHeader } from "../ui/PageHeader";
import { SegmentedControl } from "../ui/SegmentedControl";
import { useEscape } from "../ui/useEscape";
import { Breakdown, Sessions } from "./Breakdown";
import { modelName } from "./metrics";
import { Trend } from "./Trend";
import { type Range, ranges, type UsageRecord, usageReport } from "./totals";

function Dashboard({ records }: { records: UsageRecord[] }) {
  const { language } = useI18n();
  const copy = usage[language];
  const [range, changeRange] = useState<Range>("week");
  const [model, choose] = useState("");
  const report = usageReport(records, range, model, Date.now());
  const models = new Set(records.map((row) => row.model));
  return (
    <>
      <div className="settings-group">
        <div className="setting">
          <span>{copy.dateRange}</span>
          <SegmentedControl
            label={copy.dateRange}
            options={ranges.map((id) => ({ id, label: copy.ranges[id] }))}
            value={range}
            onSelect={changeRange}
          />
        </div>
        {models.size > 1 && (
          <label className="setting">
            {copy.filter}
            <select value={model} onChange={(event) => choose(event.target.value)}>
              <option value="">{copy.all}</option>
              {Array.from(models, (id) => (
                <option key={id} value={id}>
                  {modelName(id)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <Trend report={report} />
      {report.sessions.length ? (
        <>
          <Breakdown report={report} />
          <Sessions key={range + model} sessions={report.sessions} />
          {report.stats.priced > 0 && (
            <p className="hint mt-3">{report.stats.live ? copy.liveEstimate : copy.estimate}</p>
          )}
        </>
      ) : (
        <div className="usage-empty">
          <p role="status">{copy.noMatches}</p>
          <button
            type="button"
            className="link"
            onClick={() => {
              changeRange("all");
              choose("");
            }}
          >
            {copy.showAll}
          </button>
        </div>
      )}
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
  const trigger = useRef<HTMLDivElement>(null);
  const notify = useNotice();

  function close() {
    flushSync(() => set(undefined));
    opener.current?.focus();
  }
  useEscape(removal?.phase === "confirm", close);

  async function remove() {
    set({ phase: "busy" });
    try {
      await invoke("clear_usage", { confirmed: true });
      cleared();
    } catch (cause) {
      const error = nativeError(cause);
      set({ phase: "confirm", error });
      if (!trigger.current) notify({ id: "usage", message: error, error: true });
    } finally {
      clearing = undefined;
    }
  }

  if (!removal)
    return (
      <button
        type="button"
        className="quiet text-danger"
        ref={opener}
        onClick={() => set({ phase: "confirm" })}
      >
        <Trash2 /> {copy.clear}
      </button>
    );

  return (
    <div className="w-full px-2" ref={trigger}>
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
    </div>
  );
}

type Result = { records: UsageRecord[] } | { error: string };

export function Usage() {
  const { language, pages, explain } = useI18n();
  const copy = usage[language];
  const [result, set] = useState<Result>();
  const empty = useRef<HTMLHeadingElement>(null);
  const notify = useNotice();
  useEffect(() => {
    if (result) return;
    let current = true;
    async function load() {
      try {
        if (clearing) await clearing;
        if (!current) return;
        const records = await invoke<UsageRecord[]>("list_usage");
        if (current) set({ records });
      } catch (error) {
        if (current) set({ error: nativeError(error) });
      }
    }
    void load();
    return () => {
      current = false;
    };
  }, [result]);
  function cleared() {
    flushSync(() => set({ records: [] }));
    empty.current?.focus();
    notify({ id: "usage", message: (language) => usage[language].cleared });
  }
  return (
    <>
      <PageHeader title={pages.usage} />
      <div className="surface usage p-5">
        {!result ? (
          <p role="status">{copy.loading}</p>
        ) : "error" in result ? (
          <div className="actions">
            <p role="alert">{explain(result.error)}</p>
            <button className="secondary" type="button" onClick={() => set(undefined)}>
              {copy.retry}
            </button>
          </div>
        ) : result.records.length ? (
          <Dashboard records={result.records} />
        ) : (
          <div className="usage-empty">
            <ChartPie />
            <h2 tabIndex={-1} ref={empty}>
              {copy.empty}
            </h2>
          </div>
        )}
        <footer>
          <div className="actions justify-center">
            <ProviderLink page="openaiUsage">{copy.openai}</ProviderLink>
            {result && ("error" in result || result.records.length > 0) && (
              <ClearUsage cleared={cleared} />
            )}
          </div>
        </footer>
      </div>
    </>
  );
}
