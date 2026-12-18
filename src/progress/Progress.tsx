import { FileText, History, Trash2, Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import { explain } from "../desktop";
import { format } from "../i18n/format";
import { pages } from "../i18n/messages";
import { ListRow } from "../ui/ListRow";
import { NewRehearsal } from "../ui/NewRehearsal";
import { PageHeader } from "../ui/PageHeader";
import { DeleteHistory } from "./DeleteHistory";
import { type HistoryItem, history, title } from "./history";
import { SavedPractice } from "./SavedPractice";

export function Progress({ rehearse }: { rehearse?: () => void }) {
  const [entries, setEntries] = useState<HistoryItem[] | null>(null);
  const [selected, select] = useState<HistoryItem | "clear" | null>(null);
  const [error, report] = useState("");
  useEffect(() => {
    let current = true;
    history
      .all()
      .then((items) => {
        if (current) setEntries(items);
      })
      .catch((e) => {
        if (current) report(explain(e));
      });
    return () => {
      current = false;
    };
  }, []);
  return (
    <div className="history">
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
        <div className="surface row-list">
          {entries.map((entry) => (
            <ListRow
              key={entry.id}
              title={title(entry) + (entry.summary?.followUp ? " · Follow-up" : "")}
              detail={format.stamp(entry.createdMs)}
              indicators={
                <>
                  {entry.hasAudio && <Volume2 aria-label="Audio saved" />}
                  {entry.hasText && <FileText aria-label="Text saved" />}
                </>
              }
              onSelect={() => select(entry)}
            />
          ))}
        </div>
      )}
      {(!!entries?.length || error) && (
        <button type="button" className="quiet" onClick={() => select("clear")}>
          <Trash2 /> Clear history
        </button>
      )}
      {selected === "clear" ? (
        <DeleteHistory
          target="all"
          cancel={() => select(null)}
          removed={() => {
            setEntries([]);
            report("");
            select(null);
          }}
        />
      ) : (
        selected && (
          <SavedPractice
            entry={selected}
            close={() => select(null)}
            removed={() => {
              setEntries((list) => list?.filter((item) => item.id !== selected.id) ?? null);
              select(null);
            }}
          />
        )
      )}
    </div>
  );
}
