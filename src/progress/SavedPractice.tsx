import { ArrowLeft, Bookmark } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ConversationStats } from "../conversation/ConversationStats";
import { audio, explain } from "../desktop";
import { format } from "../i18n/format";
import { ComparisonNote, DeliveryStats } from "../practice/DeliveryStats";
import { PageHeader } from "../ui/PageHeader";
import { type Playback, Player } from "../ui/Player";
import {
  areas,
  type Details,
  type HistoryItem,
  history,
  levels,
  previousAnswer,
  questions,
  signalNotes,
  title,
} from "./history";

export function SavedPractice({
  entry,
  entries,
  close,
  busy,
}: {
  entry: HistoryItem;
  entries: HistoryItem[];
  close: () => void;
  busy: boolean;
}) {
  const [details, show] = useState<Details | null>(null);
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
  const mark = details?.markMs;
  const ratings = areas.filter((area) => summary?.[area]);
  const previous = summary ? previousAnswer(summary, entries, entry.id) : undefined;
  return (
    <>
      <PageHeader title={title(entry)} step />
      <section className="saved surface" aria-label={title(entry)}>
        <div className="bar flex-wrap">
          <button type="button" className="link" disabled={busy} onClick={close}>
            <ArrowLeft /> Back to Progress
          </button>
          <p className="hint">
            <bdi>{format.stamp(entry.createdMs)}</bdi>
            {summary?.language && (
              <>
                {" "}
                · <bdi>{summary.language}</bdi>
              </>
            )}
            {!summary?.conversation && summary?.followUp && " · Follow-up"}
          </p>
        </div>
        {error && <p role="alert">{error}</p>}
        {!summary && <p role="alert">This summary could not be read.</p>}
        {summary?.signal && <p>{signalNotes[summary.signal]}</p>}
        {!summary?.signal && details?.take?.interrupted && (
          <p role="status">{signalNotes.interrupted}</p>
        )}
        {summary?.conversation && summary.language && (
          <ConversationStats
            totals={summary.conversation}
            exercise={summary.exercise}
            language={summary.language}
            entries={entries}
            beforeId={entry.id}
          />
        )}
        {summary?.conversation && <h2>Selected answer</h2>}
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
            <h2>Answer</h2>
            <p className="quotation" dir="auto">
              {details.transcript}
            </p>
          </div>
        )}
        {details?.reflection && (
          <div>
            <h2>Your note</h2>
            <p className="quotation" dir="auto">
              {details.reflection}
            </p>
          </div>
        )}
        <ComparisonNote previous={previous} />
        {summary && ratings.length > 0 && (
          <section>
            <h2>Your ratings</h2>
            <dl className="saved-ratings">
              {ratings.map((area) => (
                <div key={area}>
                  <dt>{questions[area]}</dt>
                  <dd>
                    <span>{levels[(summary[area] ?? 0) - 1]}</span>
                    {previous?.summary[area] && (
                      <span className="hint block">
                        Previous · {levels[previous.summary[area] - 1]}
                      </span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {summary?.durationMs != null && (
          <details>
            <summary>Measurements</summary>
            <DeliveryStats summary={summary} previous={previous} />
          </details>
        )}
        {summary && !entry.hasAudio && !entry.hasText && (
          <p className="hint">Only the summary was saved.</p>
        )}
      </section>
    </>
  );
}
