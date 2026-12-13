import { ChevronDown, ChevronRight, FileText, History, Trash2, Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import { explain } from "../desktop";
import { format } from "../i18n/format";
import { pages } from "../i18n/messages";
import { DeleteHistory } from "./DeleteHistory";
import {
  areas,
  comparisons,
  type Entry,
  type HistoryItem,
  history,
  levels,
  questions,
  title,
} from "./history";
import { SavedPractice } from "./SavedPractice";

function compare(items: Entry[]) {
  const latest = items.at(-1);
  if (!latest) return null;
  const rows = areas.filter((area) => items.every((e) => e.summary[area]));
  const hasPace = items.every((e) => e.summary.wpm != null);
  const hasGaps = items.every((e) => e.summary.gaps != null);
  if (!hasPace && !hasGaps && !rows.length) return null;
  return (
    <section className="comparison" key={latest.summary.exercise}>
      <h2>{title(latest)} · Last three answers</h2>
      <table>
        <caption>Same opening question, oldest first</caption>
        <thead>
          <tr>
            <th scope="col">Answer</th>
            {items.map((e) => (
              <th key={e.id} scope="col">
                <bdi>{format.stamp(e.createdMs)}</bdi>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {hasPace && (
            <tr>
              <th scope="row">Words per minute</th>
              {items.map((e) => (
                <td key={e.id}>{e.summary.wpm != null && format.count(e.summary.wpm)}</td>
              ))}
            </tr>
          )}
          {hasGaps && (
            <tr>
              <th scope="row">Internal gaps</th>
              {items.map((e) => (
                <td key={e.id}>{e.summary.gaps != null && format.count(e.summary.gaps)}</td>
              ))}
            </tr>
          )}
          {rows.map((area) => (
            <tr key={area}>
              <th scope="row">{questions[area]}</th>
              {items.map((e) => (
                <td key={e.id}>{levels[(e.summary[area] ?? 0) - 1]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function Progress({ browse }: { browse: () => void }) {
  const [entries, setEntries] = useState<HistoryItem[] | null>(null);
  const [selected, select] = useState<HistoryItem | "clear" | null>(null);
  const [error, report] = useState("");
  const [expanded, expand] = useState(false);
  const tables = comparisons(
    (entries ?? []).filter((entry): entry is Entry => entry.summary !== null),
  )
    .map(compare)
    .filter(Boolean);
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
        {tables.length > 0 && (
          <button
            type="button"
            className="details-toggle"
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
          >
            <ChevronDown /> Compare answers
          </button>
        )}
      </header>
      {error && <p role="alert">{error}</p>}
      {entries?.length === 0 && (
        <div className="empty">
          <History />
          <h2>No saved practices yet</h2>
          <p>Save a summary after practice to find it here.</p>
          <button type="button" className="secondary" onClick={browse}>
            Choose an exercise
          </button>
        </div>
      )}
      {!!entries?.length && (
        <>
          {expanded && tables}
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
        </>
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
