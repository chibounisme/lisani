import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ChartPie, Trash2 } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ProviderLink } from "../conversation/ProviderLink";
import { errorValue } from "../i18n/errors";
import { usage } from "../i18n/usage";
import { useI18n } from "../i18n/useI18n";
import type { OpenReview } from "../records/call";
import { Button } from "../ui/Button";
import { ConfirmDelete } from "../ui/ConfirmDelete";
import { NewRehearsal } from "../ui/NewRehearsal";
import { useNotice } from "../ui/Notices";
import { Dashboard } from "./Dashboard";
import type { UsageRecord } from "./totals";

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
      const error = errorValue(cause);
      set({ phase: "confirm", error });
      if (!opener.current) notify({ id: "usage", message: error, error: true });
    } finally {
      clearing = undefined;
    }
  }

  return (
    <>
      <Button
        variant="quiet"
        className="library-clear"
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

type Result = { records?: UsageRecord[]; error?: string };

export function Usage({ open, practice }: { open: OpenReview; practice: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const { language, pages, explain } = useI18n();
  const copy = usage[language];
  const [result, set] = useState<Result>({});
  const restore = useRef(false);
  const [refreshing, refresh] = useState(true);
  const retry = useRef<() => void>(() => {});
  const generation = useRef(0);
  const empty = useRef<HTMLHeadingElement>(null);
  const notify = useNotice();
  useLayoutEffect(() => {
    // Review can delete a saved conversation while this page is inactive.
    refresh(true);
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
        if (current && request === generation.current) {
          set((prior) => ({ ...prior, error: errorValue(error) }));
        }
      } finally {
        if (current && request === generation.current) refresh(false);
      }
    }
    retry.current = () => {
      restore.current = true;
      refresh(true);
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
  useLayoutEffect(() => {
    if (refreshing || !restore.current) return;
    restore.current = false;
    const root = panel.current;
    if (!result.error && root && document.activeElement === document.body)
      (
        root.querySelector<HTMLButtonElement>(".usage-detail button") ?? root.querySelector("h1")
      )?.focus();
  }, [refreshing, result.error]);
  function cleared() {
    generation.current++;
    refresh(false);
    flushSync(() => set({ records: [] }));
    empty.current?.focus();
    notify({ id: "usage", message: (language) => usage[language].cleared });
  }
  return (
    <div className="library usage" ref={panel} aria-busy={refreshing}>
      <header className="library-heading">
        <h1 tabIndex={-1}>{pages.usage}</h1>
        <ProviderLink page="openaiUsage">{copy.openai}</ProviderLink>
      </header>
      {result.error && (
        <div className="library-alert">
          <p role="alert">{explain(result.error)}</p>
          <Button aria-disabled={refreshing} onClick={() => !refreshing && retry.current()}>
            {copy.retry}
          </Button>
        </div>
      )}
      {!result.records ? (
        result.error ? (
          <ClearUsage cleared={cleared} />
        ) : (
          <p role="status">{copy.loading}</p>
        )
      ) : result.records.length ? (
        <Dashboard
          records={result.records}
          panel={panel}
          open={refreshing || result.error ? undefined : open}
        >
          <ClearUsage cleared={cleared} />
        </Dashboard>
      ) : (
        <div className="library-empty">
          <ChartPie aria-hidden="true" />
          <h2 tabIndex={-1} ref={empty}>
            {copy.empty}
          </h2>
          <p>{copy.emptyHint}</p>
          <NewRehearsal open={practice} />
        </div>
      )}
    </div>
  );
}
