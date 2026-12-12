import { Bookmark, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { audio, explain } from "../desktop";
import { format } from "../i18n/format";
import { actions } from "../i18n/messages";
import { Dialog } from "../ui/Dialog";
import { type Playback, Player } from "../ui/Player";
import {
  areas,
  type Details,
  type HistoryItem,
  history,
  levels,
  questions,
  signalNotes,
  title,
} from "./history";

export function SavedPractice({
  entry,
  close,
  removed,
}: {
  entry: HistoryItem;
  close: () => void;
  removed: () => void;
}) {
  const [details, show] = useState<Details | null>(null);
  const [confirm, ask] = useState(false);
  const [error, report] = useState("");
  const player = useRef<Playback>(null);
  const summary = entry.summary;
  useEffect(() => {
    let current = true;
    let takeId: number | undefined;
    function release(id: number) {
      void audio.discard(id).catch(() => {});
    }
    if (entry.hasAudio || entry.hasText) {
      history
        .details(entry.id)
        .then((data) => {
          takeId = data.take?.id;
          if (current) show(data);
          else if (takeId !== undefined) release(takeId);
        })
        .catch((e) => {
          if (current) report(explain(e));
        });
    }
    return () => {
      current = false;
      if (takeId !== undefined) release(takeId);
    };
  }, [entry]);
  async function remove() {
    try {
      await history.remove(entry.id);
      removed();
    } catch (e) {
      report(explain(e));
      ask(false);
    }
  }
  const mark = details?.markMs;
  return (
    <Dialog title={title(entry)} onClose={close}>
      <p>
        {format.stamp(entry.createdMs)}
        {summary && (summary.followUp ? " · Follow-up" : " · Answer")}
      </p>
      {error && <p role="alert">{error}</p>}
      {confirm ? (
        <>
          <p>Delete this summary and any recording, transcript and note saved with it?</p>
          <div className="actions">
            <button type="button" className="secondary" onClick={() => ask(false)}>
              {actions.cancel}
            </button>
            <button type="button" className="primary danger" onClick={remove}>
              Delete practice
            </button>
          </div>
        </>
      ) : (
        <div className="saved">
          {!summary && <p role="alert">This summary could not be read.</p>}
          {summary?.signal && <p>{signalNotes[summary.signal]}</p>}
          {!summary?.signal && details?.take?.interrupted && (
            <p role="status">The recording was interrupted. Some audio is missing.</p>
          )}
          {details?.take && <Player ref={player} take={details.take} />}
          {mark != null && (
            <button
              type="button"
              className="link"
              onClick={() => player.current?.listen({ startMs: mark, endMs: mark + 1200 })}
            >
              <Bookmark />
              Marked at {format.duration(mark)}
            </button>
          )}
          {details?.transcript && (
            <div>
              <h3>Answer</h3>
              <p className="quotation" dir="auto">
                {details.transcript}
              </p>
            </div>
          )}
          {details?.reflection && (
            <div>
              <h3>Your note</h3>
              <p className="quotation" dir="auto">
                {details.reflection}
              </p>
            </div>
          )}
          {summary?.durationMs != null && (
            <dl className="stats">
              <div>
                <dt>Recording</dt>
                <dd>{format.duration(summary.durationMs)}</dd>
              </div>
              {summary.speechMs != null && (
                <div>
                  <dt>Speech</dt>
                  <dd>{format.decimal(summary.speechMs / 1000)} s</dd>
                </div>
              )}
              {summary.gaps != null && (
                <div>
                  <dt>Gaps</dt>
                  <dd>{format.count(summary.gaps)}</dd>
                </div>
              )}
              {summary.wpm != null && (
                <div>
                  <dt>Pace</dt>
                  <dd>{format.count(summary.wpm)} wpm</dd>
                </div>
              )}
            </dl>
          )}
          {areas.map((area) => {
            const rating = summary?.[area];
            return rating ? (
              <div className="bar" key={area}>
                {questions[area]} <strong>{levels[rating - 1]}</strong>
              </div>
            ) : null;
          })}
          {summary && !entry.hasAudio && !entry.hasText && (
            <p className="hint">Only the summary was saved.</p>
          )}
          <div className="bar">
            <button type="button" className="quiet" onClick={() => ask(true)}>
              <Trash2 />
              Delete
            </button>
            <button type="button" className="secondary" onClick={close}>
              Done
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
