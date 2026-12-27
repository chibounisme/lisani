import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { scenarioTitle } from "../../conversation/scenarios";
import { audio } from "../../desktop";
import { errorValue } from "../../i18n/errors";
import { useI18n } from "../../i18n/useI18n";
import { StepTitle } from "../../ui/StepTitle";
import { SavedAnswer } from "./answers/SavedAnswer";
import { Assessment } from "./comparison/Assessment";
import { ConversationStats } from "./comparison/ConversationStats";
import { SavedMeasurements } from "./comparison/SavedMeasurements";
import { type Details, type HistoryItem, history, practiceTitles } from "./history";
import { progress } from "./messages/practice";
import { AnswerPicker, type ReviewSection, ReviewSections } from "./ReviewControls";

export function SavedPractice({ entry, entries }: { entry: HistoryItem; entries: HistoryItem[] }) {
  const { format, language, languageName, explain } = useI18n();
  const copy = progress[language];
  const { signalNotes } = copy;
  const titles = practiceTitles(entry, language);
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
          if (current) report(errorValue(e));
        });
    }
    return () => {
      current = false;
      if (takeId !== undefined) release(takeId);
    };
  }, [entry, number]);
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
  const numbers = details?.answerNumbers;
  const navigation = numbers?.length
    ? {
        numbers,
        jump: (id: number) => {
          flushSync(() => {
            setSection("answers");
            switchAnswer(id);
          });
          tabs.current?.querySelectorAll("button")[numbers.indexOf(id)]?.focus();
        },
      }
    : undefined;
  const scenario = review && scenarioTitle(review.scene, language);
  const custom = review && scenario === review.scene.situation;
  const heading = (custom ? review.scene.listener : scenario) || entry.listener || titles.heading;
  return (
    <section className="saved review" aria-label={titles.list}>
      <div className={heading ? "practice-title" : "sr-only"}>
        <StepTitle>{heading || titles.list}</StepTitle>
      </div>
      <ReviewSections section={section} select={setSection} />
      {error && <p role="alert">{explain(error)}</p>}
      {!summary && <p role="alert">{copy.unreadable}</p>}
      {summary?.signal && <p>{signalNotes[summary.signal]}</p>}
      {!summary?.signal && details?.take?.interrupted && (
        <p role="status">{signalNotes.interrupted}</p>
      )}
      {section === "feedback" &&
        (details || !entry.hasReview) &&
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
          <SavedAnswer entry={entry} details={details} />
        </>
      )}
      {section === "timing" && (
        <SavedMeasurements entry={entry} entries={entries} details={details} />
      )}
      {summary && !entry.hasAudio && !entry.hasText && !entry.hasReview && (
        <p className="hint">{copy.summary}</p>
      )}
      <details className="details practice-info">
        <summary>{copy.info}</summary>
        {custom && <p dir="auto">{scenario}</p>}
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
      </details>
    </section>
  );
}
