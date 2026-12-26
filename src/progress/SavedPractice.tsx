import { Bookmark, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Assessment } from "../conversation/Assessment";
import { ConversationStats } from "../conversation/ConversationStats";
import { scenarioTitle } from "../conversation/scenarios";
import { audio, explain as nativeError } from "../desktop";
import { callMessages } from "../i18n/conversation";
import { progress } from "../i18n/Progress";
import { review as reviewMessages } from "../i18n/review";
import { useI18n } from "../i18n/useI18n";
import { MomentReview } from "../practice/MomentReview";
import { AnswerPicker, type ReviewSection, ReviewSections } from "../practice/ReviewControls";
import { Button } from "../ui/Button";
import { PageHeader } from "../ui/PageHeader";
import { type Playback, Player } from "../ui/Player";
import { type Details, type HistoryItem, history, title } from "./history";
import { SavedMeasurements } from "./SavedMeasurements";
import { SavedMoments } from "./SavedMoments";

export function SavedPractice({ entry, entries }: { entry: HistoryItem; entries: HistoryItem[] }) {
  const { format, language, languageName, explain } = useI18n();
  const copy = progress[language];
  const { signalNotes } = copy;
  const name = title(entry, language);
  const [section, setSection] = useState<ReviewSection>(
    entry.hasReview
      ? "feedback"
      : entry.hasAudio || entry.hasText
        ? "answers"
        : entry.summary?.conversation?.assessment
          ? "feedback"
          : "timing",
  );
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
          if (current) {
            show(data);
            if (
              number === undefined &&
              !entry.hasReview &&
              !entry.hasAudio &&
              data.reflection &&
              !data.transcript
            )
              setSection("timing");
          } else if (takeId !== undefined) release(takeId);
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
  const tabs = useRef<HTMLDivElement>(null);
  const first = details?.answerNumbers?.[0];
  const navigation = first
    ? {
        first,
        offset: 0,
        disabled: false,
        jump: (i: number) => {
          flushSync(() => {
            setSection("answers");
            switchAnswer(i + first);
          });
          tabs.current?.querySelectorAll("button")[i]?.focus();
        },
      }
    : undefined;
  const phrases = details?.take && !details.take.interrupted ? details.phrases : undefined;
  return (
    <>
      <PageHeader
        title={copy.savedPractice}
        step
        subtitle={
          review
            ? scenarioTitle(review.scene, language)
            : name === copy.savedPractice
              ? undefined
              : name
        }
      />
      <section className="saved review" aria-label={name}>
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
        <ReviewSections section={section} select={setSection} saved />
        {error && <p role="alert">{explain(error)}</p>}
        {!summary && <p role="alert">{copy.unreadable}</p>}
        {section === "feedback" &&
          review &&
          scenarioTitle(review.scene, language) === review.scene.situation && (
            <p className="hint">
              {callMessages[language].listener} · <bdi>{review.scene.listener}</bdi>
            </p>
          )}
        {summary?.signal && <p>{signalNotes[summary.signal]}</p>}
        {!summary?.signal && details?.take?.interrupted && (
          <p role="status">{signalNotes.interrupted}</p>
        )}
        {section === "feedback" &&
          (review?.feedback ? (
            <Assessment evaluation={review.feedback} navigation={navigation} />
          ) : summary?.conversation?.assessment ? (
            <Assessment ratings={summary.conversation.assessment} />
          ) : (
            <p className="hint">{copy.noReview}</p>
          ))}
        {section !== "answers" && summary?.conversation && summary.language && (
          <ConversationStats
            totals={summary.conversation}
            exercise={summary.exercise}
            language={summary.language}
            entries={entries}
            beforeId={entry.id}
          />
        )}
        {section === "answers" && (
          <>
            {selected && details?.answerNumbers ? (
              <AnswerPicker
                ref={tabs}
                numbers={details.answerNumbers}
                current={number ?? selected}
                select={switchAnswer}
              />
            ) : (
              summary?.conversation &&
              (review || entry.hasText || entry.hasAudio) && (
                <h2>
                  {review ? copy.savedAnswer(format.count(review.answerNumber)) : copy.selected}
                </h2>
              )
            )}
            {!entry.hasAudio && (!entry.hasText || (details && !details.transcript)) && (
              <p className="hint">{copy.noAnswers}</p>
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
              <Button
                variant="link"
                onClick={() => player.current?.listen({ startMs: mark, endMs: mark + 1200 })}
              >
                <Bookmark />
                {copy.marked(format.duration(mark))}
              </Button>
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
                      <Button variant="link" onClick={() => player.current?.listen(phrase)}>
                        <Play />
                        {reviewMessages[language].phrase(
                          format.count(index + 1),
                          format.duration(phrase.startMs),
                        )}
                      </Button>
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
          </>
        )}
        {section === "timing" && (
          <SavedMeasurements entry={entry} entries={entries} details={details} />
        )}
        {summary && !entry.hasAudio && !entry.hasText && !entry.hasReview && (
          <p className="hint">{copy.summary}</p>
        )}
      </section>
    </>
  );
}
