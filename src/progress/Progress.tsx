import { ChevronRight, FileText, History, Trash2, Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import { explain } from "../desktop";
import { format } from "../i18n/format";
import { pages } from "../i18n/messages";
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
      <header className="page-title">
        <h1>{pages.progress}</h1>
      </header>
      {error && <p role="alert">{error}</p>}
      {entries?.length === 0 && (
        <div className="empty">
          <History />
          <h2>No saved practices yet</h2>
          {rehearse && (
            <button type="button" className="primary" onClick={rehearse}>
              New rehearsal
            </button>
          )}
        </div>
      )}
      {!!entries?.length && (
        <div className="history-list">
          {entries.map((entry) => (
            <button
              type="button"
              className="exercise-row"
              key={entry.id}
              onClick={() => select(entry)}
            >
              <span className="history-label">
                <strong>
                  {title(entry)}
                  {entry.summary?.followUp && " · Follow-up"}
                </strong>
                <bdi>{format.stamp(entry.createdMs)}</bdi>
              </span>
              {entry.hasAudio && <Volume2 aria-label="Audio saved" />}
              {entry.hasText && <FileText aria-label="Text saved" />}
              <ChevronRight />
            </button>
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
