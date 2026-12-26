import { ArrowLeft, Trash2 } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../i18n/useI18n";
import type { OpenReview } from "../records/call";
import { focusScenario } from "../shell/Today";
import { Button } from "../ui/Button";
import { useEscape } from "../ui/useEscape";
import { ConfirmRemoval } from "./ConfirmRemoval";
import { type Entry, entries, search } from "./entries";
import { History } from "./History";
import { SavedPractice } from "./legacy/SavedPractice";
import { messages } from "./messages";

import { Stats } from "./Stats";
import { useLibrary } from "./useLibrary";

type Props = {
  mode: "progress" | "stats";
  open: OpenReview;
  navigate: (to: "progress" | "stats" | "today", after?: () => void) => void;
  online: boolean;
};

type Position = { key: string; index: number; scroll: number };

export function Library({ mode, open, navigate, online }: Props) {
  const { language, explain, pages } = useI18n();
  const copy = messages[language];
  const stats = mode === "stats";
  const { data, busy, reload } = useLibrary(!stats);
  const [query, setQuery] = useState("");
  const [selected, select] = useState<Entry>();
  const [removal, confirm] = useState<Entry | "all">();
  const panel = useRef<HTMLDivElement>(null);
  const position = useRef<Position>(null);
  const detail = selected && "practice" in selected ? selected.practice : undefined;
  const calls = data?.calls ?? [];
  const rows = useMemo(
    () => (stats || !data ? [] : entries(data.calls, data.practices, language)),
    [stats, data, language],
  );
  const visible = search(rows, query);
  function practice() {
    navigate("today", focusScenario);
  }
  function remember(key: string) {
    const root = panel.current;
    if (!root) return;
    const index = Array.from(root.querySelectorAll<HTMLElement>("[data-entry]")).findIndex(
      (el) => el.dataset.entry === key,
    );
    position.current = { key, index, scroll: root.scrollTop };
  }
  const show: OpenReview = (id, atMs, focus) => {
    const source =
      document.activeElement instanceof HTMLElement
        ? document.activeElement.dataset.entry
        : undefined;
    remember(source ?? `call-${id}`);
    open(id, atMs, focus);
  };
  function visit(row: Entry) {
    if ("call" in row) return show(row.call.id);
    remember(row.key);
    select(row);
  }
  useLayoutEffect(() => {
    const root = panel.current;
    if (root && detail) root.scrollTop = 0;
  }, [detail]);
  useLayoutEffect(() => {
    const root = panel.current;
    const saved = position.current;
    if (!root || detail || !saved || busy || removal) return;
    position.current = null;
    const targets = Array.from(root.querySelectorAll<HTMLElement>("[data-entry]"));
    const target =
      targets.find((el) => el.dataset.entry === saved.key) ??
      targets[saved.index] ??
      targets.at(-1);
    root.scrollTop = target ? saved.scroll : 0;
    (target ?? root.querySelector("h1"))?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest" });
  }, [busy, detail, removal]);
  useEscape(!!detail && !removal, () => select(undefined));
  function removed() {
    if (removal === "all") {
      position.current = { key: "", index: 0, scroll: 0 };
      setQuery("");
    } else if (removal && !detail) remember(removal.key);
    confirm(undefined);
    select(undefined);
    reload();
  }
  return (
    <div className="library" ref={panel} aria-busy={busy}>
      {detail ? (
        <div className="library-practice">
          <div className="bar">
            <Button variant="quiet" onClick={() => select(undefined)}>
              <ArrowLeft />
              {copy.back}
            </Button>
            <Button variant="quiet" onClick={() => confirm(selected)}>
              <Trash2 />
              {copy.delete}
            </Button>
          </div>
          <SavedPractice entry={detail} entries={data?.practices ?? []} />
        </div>
      ) : (
        <>
          <header className="library-heading">
            <h1 tabIndex={-1}>{pages[mode]}</h1>
            {stats ? (
              <Button variant="quiet" onClick={() => navigate("progress")}>
                {copy.openHistory}
              </Button>
            ) : calls.length > 0 ? (
              <Button variant="quiet" onClick={() => navigate("stats")}>
                {copy.openStats}
              </Button>
            ) : null}
          </header>
          {!data && <p role="status">{stats ? copy.loadingStats : copy.loading}</p>}
          {data?.error && (
            <div className="library-alert">
              <p role="alert">{explain(data.error)}</p>
              <Button onClick={reload} disabled={busy}>
                {copy.retry}
              </Button>
            </div>
          )}
          {data &&
            (!data.error || rows.length > 0) &&
            (stats ? (
              <Stats calls={calls} open={show} practice={practice} />
            ) : (
              <History
                rows={visible}
                hasEntries={!!rows.length}
                query={query}
                setQuery={setQuery}
                online={online}
                visit={visit}
                remove={confirm}
                practice={practice}
              />
            ))}
        </>
      )}
      {removal && <ConfirmRemoval row={removal} done={removed} cancel={() => confirm(undefined)} />}
    </div>
  );
}
