import { Bookmark, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Assessment } from "../conversation/Assessment";
import { ConversationStats } from "../conversation/ConversationStats";
import { audio, explain as nativeError } from "../desktop";
import { callMessages } from "../i18n/conversation";
import { progress } from "../i18n/Progress";
import { review as reviewMessages } from "../i18n/review";
import { useI18n } from "../i18n/useI18n";
import { ComparisonNote, DeliveryStats } from "../practice/DeliveryStats";
import { MomentReview } from "../practice/MomentReview";
import { PageHeader } from "../ui/PageHeader";
import { type Playback, Player } from "../ui/Player";
import { areas, type Details, type HistoryItem, history, previousAnswer, title } from "./history";
import { SavedMoments } from "./SavedMoments";

export function SavedPractice({ entry, entries }: { entry: HistoryItem; entries: HistoryItem[] }) {
  const { format, language, languageName, explain } = useI18n();
  const copy = progress[language];
  const { questions, levels, signalNotes } = copy;
  const name = title(entry, language);
  const [number, select] = useState<number>();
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
    if (entry.hasAudio || entry.hasText || entry.hasReview) {
      history
        .details(entry.id, number)
        .then((data) => {
          takeId = data.take?.id;
          if (current) show(data);
          else if (takeId !== undefined) release(takeId);
        })
        .catch((e) => {
          if (current) report(nativeError(e));
        });
    }
    return () => {
      current = false;
      if (takeId !== undefined) release(takeId);
    };
  }, [entry, number]);
  const mark = details?.markMs;
  const selected = details?.selectedNumber;
  function switchAnswer(n: number) {
    if (!details || n === (number ?? selected)) return;
    report("");
    show({
      answerNumbers: details.answerNumbers,
      selectedNumber: selected,
      review: details.review,
      reflection: details.reflection,
      take: null,
      transcript: null,
      markMs: null,
    });
    select(n);
  }
  const review = details?.review;
  const tabs = useRef<HTMLFieldSetElement>(null);
  const first = details?.answerNumbers?.[0];
  const navigation = first
    ? {
        first,
        offset: 0,
        disabled: false,
        jump: (i: number) => {
          switchAnswer(i + first);
          tabs.current?.querySelectorAll("button")[i]?.focus();
        },
      }
    : undefined;
  const phrases = details?.take && !details.take.interrupted ? details.phrases : undefined;
  const ratings = areas.filter((area) => summary?.[area]);
  const previous = summary ? previousAnswer(summary, entries, entry.id) : undefined;
  return (
    <>
      <PageHeader title={name} step />
      <section className="saved surface" aria-label={name}>
        <p className="hint">
          <bdi>{format.stamp(entry.createdMs)}</bdi>
          {summary?.language && (
            <>
              {" "}
              · <bdi>{languageName(summary.language)}</bdi>
            </>
          )}
          {!summary?.conversation && summary?.followUp && ` · ${copy.followUp}`}
        </p>
        {error && <p role="alert">{explain(error)}</p>}
        {!summary && <p role="alert">{copy.unreadable}</p>}
        {review && (
          <div>
            <h2>{copy.savedScene}</h2>
            <p className="quotation" dir="auto">
              {review.scene.situation}
            </p>
            <p className="hint">
              {callMessages[language].listener} · <bdi>{review.scene.listener}</bdi>
            </p>
          </div>
        )}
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
        {review?.feedback ? (
          <Assessment evaluation={review.feedback} navigation={navigation} />
        ) : summary?.conversation?.assessment ? (
          <Assessment ratings={summary.conversation.assessment} />
        ) : (
          summary?.conversation && <p className="hint">{copy.noReview}</p>
        )}
        {selected && details?.answerNumbers ? (
          <fieldset ref={tabs} className="tabs" aria-label={reviewMessages[language].answers}>
            {details.answerNumbers.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={n === (number ?? selected)}
                onClick={() => switchAnswer(n)}
              >
                {reviewMessages[language].answer(format.count(n))}
              </button>
            ))}
          </fieldset>
        ) : (
          summary?.conversation && (
            <h2>{review ? copy.savedAnswer(format.count(review.answerNumber)) : copy.selected}</h2>
          )
        )}
        {details?.take && <Player ref={player} take={details.take} frames={details.frames} />}
        {details?.take && details.moments?.some((m) => m.status !== "dismissed") && (
          <MomentReview
            moments={details.moments}
            frames={details.frames}
            play={(range) => player.current?.listen(range)}
          />
        )}
        {mark != null && (
          <button
            type="button"
            className="link"
            onClick={() => player.current?.listen({ startMs: mark, endMs: mark + 1200 })}
          >
            <Bookmark />
            {copy.marked(format.duration(mark))}
          </button>
        )}
        {details?.take && !details.take.interrupted && !summary?.signal && (
          <SavedMoments take={details.take} play={(range) => player.current?.listen(range)} />
        )}
        {details?.transcript && (
          <div>
            <h2>{copy.answer}</h2>
            {phrases?.length ? (
              phrases.map((phrase, index) => (
                <div className="saved-phrase" key={phrase.startMs}>
                  <button
                    className="link"
                    type="button"
                    onClick={() => player.current?.listen(phrase)}
                  >
                    <Play />
                    {reviewMessages[language].phrase(
                      format.count(index + 1),
                      format.duration(phrase.startMs),
                    )}
                  </button>
                  <p className="quotation" dir="auto">
                    {phrase.text}
                  </p>
                </div>
              ))
            ) : (
              <p className="quotation" dir="auto">
                {details.transcript}
              </p>
            )}
          </div>
        )}
        {selected && <p className="hint">{copy.aboutAnswer(format.count(selected))}</p>}
        {details?.reflection && (
          <div>
            <h2>{copy.note}</h2>
            <p className="quotation" dir="auto">
              {details.reflection}
            </p>
          </div>
        )}
        <ComparisonNote previous={previous} />
        {summary && ratings.length > 0 && (
          <section aria-label={copy.ratings}>
            <h2>{copy.ratings}</h2>
            <dl className="saved-ratings">
              {ratings.map((area) => (
                <div key={area}>
                  <dt>{questions[area]}</dt>
                  <dd>
                    <span>{levels[(summary[area] ?? 0) - 1]}</span>
                    {previous?.summary[area] && (
                      <span className="hint block">
                        {copy.previous} · {levels[previous.summary[area] - 1]}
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
            <summary>{copy.measurements}</summary>
            <DeliveryStats summary={summary} previous={previous} />
          </details>
        )}
        {summary && !entry.hasAudio && !entry.hasText && !entry.hasReview && (
          <p className="hint">{copy.summary}</p>
        )}
      </section>
    </>
  );
}
