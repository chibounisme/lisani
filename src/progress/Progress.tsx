import { ArrowLeft, FileText, History, Trash2, Volume2 } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { explain } from "../desktop";
import { format } from "../i18n/format";
import { pages } from "../i18n/messages";
import { changeView } from "../ui/changeView";
import { ListRow } from "../ui/ListRow";
import { NewRehearsal } from "../ui/NewRehearsal";
import { useNotice } from "../ui/Notices";
import { PageHeader } from "../ui/PageHeader";
import { useEscape } from "../ui/useEscape";
import { DeleteHistory } from "./DeleteHistory";
import { type HistoryItem, history, title } from "./history";
import { SavedPractice } from "./SavedPractice";

type Removal = { phase: "confirm"; error?: string } | { phase: "busy" };

export function Progress({ rehearse }: { rehearse?: () => void }) {
  const [entries, setEntries] = useState<HistoryItem[] | null>(null);
  const [entry, select] = useState<HistoryItem | null>(null);
  const [error, report] = useState("");
  const [removal, setRemoval] = useState<Removal | null>(null);
  const busy = removal?.phase === "busy";
  const notify = useNotice();
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const position = useRef<{ index: number; scroll: number }>(null);

  useEffect(() => {
    let current = true;
    async function load() {
      try {
        const items = await history.all();
        if (current) setEntries(items);
      } catch (e) {
        if (current) report(explain(e));
      }
    }
    void load();
    return () => {
      current = false;
    };
  }, []);

  useLayoutEffect(() => {
    const content = panel.current?.closest("main");
    const saved = position.current;
    if (!content || !saved) return;
    if (entry) {
      content.scrollTop = 0;
      return;
    }
    position.current = null;
    const row = entries?.[saved.index] ?? entries?.at(-1);
    const target = row ? document.getElementById(`practice-${row.id}`) : content;
    content.scrollTop = row ? saved.scroll : 0;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest" });
  }, [entry, entries]);

  function open(next: HistoryItem | null) {
    changeView(() => {
      setRemoval(null);
      select(next);
    });
  }
  function cancel() {
    flushSync(() => setRemoval(null));
    trigger.current?.focus();
  }
  useEscape(!busy && (!!entry || !!removal), () => (removal ? cancel() : open(null)));

  async function remove() {
    setRemoval({ phase: "busy" });
    try {
      await history.remove(entry ? entry.id : "all");
      if (!entry) position.current = { index: 0, scroll: 0 };
      setEntries(entry && entries ? entries.filter((item) => item.id !== entry.id) : []);
      report("");
      open(null);
      notify({ id: "history", message: entry ? "Practice deleted." : "History cleared." });
    } catch (e) {
      const error = explain(e);
      setRemoval({ phase: "confirm", error });
      if (!panel.current) notify({ id: "history", error: true, message: error });
    }
  }

  return (
    <div className="history" ref={panel}>
      {entry ? (
        <SavedPractice entry={entry} entries={entries ?? []} />
      ) : (
        <>
          <PageHeader title={pages.progress} />
          {error && <p role="alert">{error}</p>}
          {entries?.length === 0 && (
            <div className="surface empty">
              <History />
              <h2>No saved practices yet</h2>
              {rehearse && <NewRehearsal open={rehearse} />}
            </div>
          )}
          {!!entries?.length && (
            <div className="surface row-list" inert={busy}>
              {entries.map((item, index) => (
                <ListRow
                  key={item.id}
                  id={`practice-${item.id}`}
                  title={
                    title(item) +
                    (!item.summary?.conversation && item.summary?.followUp ? " · Follow-up" : "")
                  }
                  detail={
                    format.stamp(item.createdMs) +
                    (item.summary?.conversation
                      ? ` · ${format.count(item.summary.conversation.answers)} ${item.summary.conversation.answers === 1 ? "answer" : "answers"}`
                      : "")
                  }
                  indicators={
                    <>
                      {item.hasAudio && <Volume2 aria-label="Audio saved" />}
                      {item.hasText && <FileText aria-label="Text saved" />}
                    </>
                  }
                  onSelect={(button) => {
                    position.current = { index, scroll: button.closest("main")?.scrollTop ?? 0 };
                    open(item);
                  }}
                />
              ))}
            </div>
          )}
        </>
      )}
      {removal ? (
        <DeleteHistory
          entry={entry}
          busy={busy}
          error={busy ? undefined : removal.error}
          cancel={cancel}
          confirm={remove}
        />
      ) : (
        (!!entries?.length || error) && (
          <div className="shortcuts-row">
            {entry && (
              <button type="button" className="shortcut" onClick={() => open(null)}>
                <ArrowLeft /> Back to Progress
              </button>
            )}
            <button
              ref={trigger}
              type="button"
              className="quiet text-danger"
              onClick={() => setRemoval({ phase: "confirm" })}
            >
              <Trash2 /> {entry ? "Delete" : "Clear history"}
            </button>
          </div>
        )
      )}
    </div>
  );
}
