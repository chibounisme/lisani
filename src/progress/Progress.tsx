import { ChevronRight, Clock3, FileText, History, Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import { explain } from "../desktop";
import { format } from "../i18n/format";
import { actions, pages } from "../i18n/messages";
import { Dialog } from "../ui/Dialog";
import {
  areas,
  comparisons,
  type Entry,
  type HistoryItem,
  history,
  levels,
  nextStep,
  questions,
  title,
} from "./history";
import { SavedPractice } from "./SavedPractice";

function Latest({ entry }: { entry: HistoryItem }) {
  const summary = entry.summary;
  if (!summary) return null;
  const { durationMs, speechMs } = summary;
  return (
    <section className="listening latest">
      <span className="kicker">Latest practice · {title(entry)}</span>
      <h2>
        {durationMs == null
          ? "You practiced without recording"
          : speechMs == null
            ? "No speech measurements saved"
            : `Detected speech · ${format.decimal(speechMs / 1000)} s of ${format.decimal(durationMs / 1000)} s`}
      </h2>
      <p>{nextStep(summary)}</p>
    </section>
  );
}

function Compare({ items }: { items: Entry[] }) {
  const latest = items.at(-1);
  if (!latest) return null;
  const rows = areas.filter((area) => items.every((e) => e.summary[area]));
  const hasPace = items.every((e) => e.summary.wpm != null);
  const hasGaps = items.every((e) => e.summary.gaps != null);
  if (!hasPace && !hasGaps && !rows.length) return null;
  return (
    <details className="comparison">
      <summary>{title(latest)} · Last three answers</summary>
      <p className="hint">
        Oldest to newest for the same opening question. A faster answer or fewer gaps may not suit
        your listener.
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">Measure</th>
            {items.map((e) => (
              <th key={e.id} scope="col">
                {format.day(e.createdMs)}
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
    </details>
  );
}

export function Progress({ browse }: { browse: () => void }) {
  const [entries, setEntries] = useState<HistoryItem[] | null>(null);
  const [selected, select] = useState<HistoryItem | null>(null);
  const [confirm, ask] = useState(false);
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
  async function clear() {
    try {
      await history.clear();
      setEntries([]);
      report("");
    } catch (e) {
      report(explain(e));
    } finally {
      ask(false);
    }
  }
  return (
    <>
      <header className="page-title">
        <h1>{pages.progress}</h1>
        {(!!entries?.length || error) && (
          <button type="button" className="quiet" onClick={() => ask(true)}>
            Clear history
          </button>
        )}
      </header>
      {error && <p role="alert">{error}</p>}
      {entries?.length === 0 && (
        <div className="empty">
          <History />
          <h2>No saved practices yet</h2>
          <p>Save a summary when you finish to see what you tried and what to practice next.</p>
          <button type="button" className="secondary" onClick={browse}>
            Choose an exercise
          </button>
        </div>
      )}
      {!!entries?.length && (
        <>
          {entries[0] && <Latest entry={entries[0]} />}
          <p className="hint">
            Progress compares the last three answers to the same opening question when they share a
            measurement or reflection. Guided practice, free speaking and rehearsals stay separate.
          </p>
          {comparisons(entries.filter((entry): entry is Entry => entry.summary !== null)).map(
            (group) => (
              <Compare key={group[0]?.summary.exercise} items={group} />
            ),
          )}
          <div className="exercise-list">
            {entries.map((entry) => (
              <button
                type="button"
                className="exercise-row"
                key={entry.id}
                onClick={() => select(entry)}
              >
                <span className="skill-symbol">
                  {entry.hasAudio ? (
                    <Volume2 aria-label="Audio saved" />
                  ) : entry.hasText ? (
                    <FileText aria-label="Text saved" />
                  ) : (
                    <Clock3 />
                  )}
                </span>
                <span>
                  <strong>{title(entry)}</strong>
                  <span>
                    {format.stamp(entry.createdMs)}
                    {entry.summary && (entry.summary.followUp ? " · Follow-up" : " · Answer")}
                    {entry.summary?.durationMs != null &&
                      ` · ${format.duration(entry.summary.durationMs)}`}
                  </span>
                </span>
                <ChevronRight className="trailing" />
              </button>
            ))}
          </div>
        </>
      )}
      {selected && (
        <SavedPractice
          entry={selected}
          close={() => select(null)}
          removed={() => {
            setEntries((list) => list?.filter((item) => item.id !== selected.id) ?? null);
            select(null);
          }}
        />
      )}
      {confirm && (
        <Dialog title="Clear your entire history?" onClose={() => ask(false)}>
          <p>
            This permanently removes all saved summaries, audio, text and notes from Lisani on this
            device.
          </p>
          <div className="actions">
            <button type="button" className="secondary" onClick={() => ask(false)}>
              {actions.cancel}
            </button>
            <button type="button" className="primary danger" onClick={clear}>
              Delete all practices
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
