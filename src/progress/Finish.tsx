import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Benchmark } from "../conversation/benchmark";
import type { Partner } from "../conversation/partners";
import { audio, explain as nativeError } from "../desktop";
import { benchmark } from "../i18n/benchmark";
import { progress } from "../i18n/Progress";
import { useI18n } from "../i18n/useI18n";
import type { Answer } from "../practice/useAnswers";
import { useNotice } from "../ui/Notices";
import { PageHeader } from "../ui/PageHeader";
import { useEscape } from "../ui/useEscape";
import { buildSave, history, type Keep, type Ratings, type SavedReview } from "./history";

import { KeepAnswers } from "./KeepAnswers";

type Props = {
  answers: Answer[];
  exercise: string;
  turns: {
    label: string;
    offset: number;
    language: Partner["language"];
    conversation?: Benchmark;
    review?: SavedReview;
    pending: boolean;
  }[];
  initial: number;
  summaryByDefault: boolean;
  goBack: () => void;
  close: () => Promise<void>;
};

const selfRatings = ["clarity", "findingWords", "ease"] as const;

export function Finish({
  answers,
  exercise,
  turns,
  initial,
  summaryByDefault,
  goBack,
  close,
}: Props) {
  const { language, explain, fieldDirection } = useI18n();
  const copy = progress[language];
  const { questions, levels, signalNotes } = copy;
  const notify = useNotice();
  const [index, select] = useState(initial);
  const [save, offer] = useState(summaryByDefault);
  const [choices, setChoices] = useState<Record<number, Keep>>({});
  const [reflections, setReflections] = useState<Record<number, Ratings>>({});
  const keep = choices[index] ?? {};
  const ratings = reflections[index] ?? {};
  const include = (choice: Keep) => setChoices({ ...choices, [index]: choice });
  const rate = (values: Ratings) =>
    setReflections({ ...reflections, [index]: { ...ratings, ...values } });
  const [error, report] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  useEscape(!busy && !saved, goBack);
  useEffect(() => {
    void audio.stop().catch((cause) => report(nativeError(cause)));
  }, []);
  const answer = answers[index];
  const turn = turns[index];
  if (!answer || !turn) return null;
  const review = turn.review;
  const others = turns.flatMap((other, i) => {
    const item = answers[i];
    if (!item || i === index || other.offset !== turn.offset || !other.review || !review) return [];
    return [{ answer: item, answerNumber: other.review.answerNumber }];
  });
  const pending = answer.pending || turn.pending;
  async function finish(selected: Answer, language: Partner["language"], conversation?: Benchmark) {
    if (lock.current) return;
    lock.current = true;
    report("");
    setBusy(true);
    try {
      if (save && !saved) {
        await history.save(
          buildSave(exercise, language, selected, ratings, keep, conversation, review, others),
        );
        setSaved(true);
      }
      await close();
      if (save)
        notify({
          id: "history",
          message: (language) => progress[language].saved,
          action: "progress",
        });
    } catch (e) {
      report(nativeError(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <main className="page">
      <PageHeader step title={copy.finish} />
      <div className="surface review">
        {saved ? (
          error && <p role="status">{copy.saved}</p>
        ) : (
          <fieldset disabled={busy} className="finish-options" aria-label={copy.options}>
            <label className="check">
              <input
                type="checkbox"
                checked={save}
                aria-describedby="save-details"
                onChange={(e) => offer(e.target.checked)}
              />
              {copy.save}
            </label>
            {save ? (
              <>
                <p className="hint" id="save-details">
                  {turn.conversation
                    ? copy.details(
                        benchmark[language].answers(turn.conversation.answers),
                        !!turn.conversation.assessment,
                      )
                    : copy.incomplete}{" "}
                  {answers.length > 1 && copy.applies}
                </p>
                {answers.length > 1 && (
                  <label className="keep-take">
                    {copy.keepAnswer}
                    <select value={index} onChange={(e) => select(Number(e.target.value))}>
                      {answers.map((a, i) => (
                        <option value={i} key={a.take.id}>
                          {turns[i]?.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {review && (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={!!keep.review}
                      onChange={(e) => include({ ...keep, review: e.target.checked })}
                    />
                    {review.feedback ? copy.keepReview : copy.keepScene}
                  </label>
                )}
                {pending && <p role="status">{copy.checking}</p>}
                {answer.signal && answer.signal !== "usable" && (
                  <p role="status">{signalNotes[answer.signal]}</p>
                )}
                <KeepAnswers
                  answer={answer}
                  count={others.length + 1}
                  keep={keep}
                  include={include}
                />
                <details>
                  <summary>{copy.reflection}</summary>
                  {selfRatings.map((area) => (
                    <label key={area} className="rating">
                      {questions[area]}
                      <select
                        value={ratings[area] ?? ""}
                        onChange={(e) => rate({ [area]: Number(e.target.value) || undefined })}
                      >
                        <option value="">{copy.skip}</option>
                        {levels.map((level, i) => (
                          <option key={level} value={i + 1}>
                            {level}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                  <label className="field">
                    {copy.privateNote}
                    <textarea
                      dir={fieldDirection(keep.note)}
                      value={keep.note ?? ""}
                      rows={3}
                      maxLength={1800}
                      onChange={(e) => include({ ...keep, note: e.target.value })}
                    />
                  </label>
                </details>
              </>
            ) : (
              <p className="hint" id="save-details">
                {copy.usage}
              </p>
            )}
          </fieldset>
        )}
        {error && <p role="alert">{explain(error)}</p>}
        <div className="actions review-actions">
          {!saved && (
            <button type="button" disabled={busy} className="secondary" onClick={goBack}>
              {copy.review}
            </button>
          )}
          <button
            type="button"
            className={save ? "primary prominent" : "primary danger"}
            disabled={busy || (!saved && save && pending)}
            onClick={() => finish(answer, turn.language, turn.conversation)}
          >
            <Check />
            {saved ? copy.close : save ? copy.saveFinish : copy.discard}
          </button>
        </div>
      </div>
    </main>
  );
}
