import { invoke } from "@tauri-apps/api/core";
import { ChartPie, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ProviderLink } from "../conversation/ProviderLink";
import { explain } from "../desktop";
import { pages } from "../i18n/messages";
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
  const [range, changeRange] = useState<Range>("week");
  const [model, choose] = useState("");
  const report = usageReport(records, range, model, Date.now());
  const models = new Set(records.map((row) => row.model));
  return (
    <>
      <div className="settings-group">
        <div className="setting">
          <span>Date range</span>
          <SegmentedControl
            label="Date range"
            options={ranges}
            value={range}
            onSelect={changeRange}
          />
        </div>
        <label className="setting">
          Filter by model
          <select value={model} onChange={(event) => choose(event.target.value)}>
            <option value="">All models</option>
            {Array.from(models, (id) => (
              <option key={id} value={id}>
                {modelName(id)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Trend report={report} />
      {report.sessions.length ? (
        <>
          <Breakdown report={report} />
          <Sessions key={range + model} sessions={report.sessions} />
        </>
      ) : (
        <div className="usage-empty">
          <p role="status">No sessions match these filters.</p>
          <button
            type="button"
            className="link"
            onClick={() => {
              changeRange("all");
              choose("");
            }}
          >
            Show all usage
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
      const error = explain(cause);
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
        <Trash2 /> Clear usage
      </button>
    );

  return (
    <div className="w-full px-2" ref={trigger}>
      <ConfirmDelete
        title="Clear all usage?"
        label="Delete usage"
        busy={removal.phase === "busy"}
        error={removal.phase === "confirm" ? removal.error : undefined}
        cancel={close}
        confirm={() => {
          clearing ??= remove();
        }}
      >
        Permanently delete usage for every model and date on this device. Saved practices and OpenAI
        billing stay unchanged.
      </ConfirmDelete>
    </div>
  );
}

type Result = { records: UsageRecord[] } | { error: string };

export function Usage() {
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
        if (current) set({ error: explain(error) });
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
    notify({ id: "usage", message: "Usage cleared." });
  }
  return (
    <>
      <PageHeader title={pages.usage} />
      <div className="surface usage p-5">
        {!result ? (
          <p role="status">Loading usage…</p>
        ) : "error" in result ? (
          <div className="actions">
            <p role="alert">{result.error}</p>
            <button className="secondary" type="button" onClick={() => set(undefined)}>
              Try again
            </button>
          </div>
        ) : result.records.length ? (
          <Dashboard records={result.records} />
        ) : (
          <div className="usage-empty">
            <ChartPie />
            <h2 tabIndex={-1} ref={empty}>
              No usage yet
            </h2>
            <p>
              After your first partner reply or voice test, you’ll see estimated costs and token
              counts here.
            </p>
          </div>
        )}
        <footer>
          <p className="hint">
            Estimates in USD cover completed replies on this device. OpenAI may also charge for
            interrupted requests.
          </p>
          <div className="actions justify-center">
            <ProviderLink page="openaiUsage">OpenAI usage</ProviderLink>
            {result && ("error" in result || result.records.length > 0) && (
              <ClearUsage cleared={cleared} />
            )}
          </div>
        </footer>
      </div>
    </>
  );
}
