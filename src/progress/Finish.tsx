import { ChevronLeft, NotebookPen } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Benchmark } from "../conversation/benchmark";
import type { Partner } from "../conversation/partners";
import { audio, explain as nativeError } from "../desktop";
import { benchmark } from "../i18n/benchmark";
import { progress } from "../i18n/Progress";
import { useI18n } from "../i18n/useI18n";
import type { Answer } from "../practice/useAnswers";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { ListRow } from "../ui/ListRow";
import { useNotice } from "../ui/Notices";
import { PageHeader } from "../ui/PageHeader";
import { SettingSwitch } from "../ui/SettingSwitch";
import { useEscape } from "../ui/useEscape";
import { buildSave, history, type Keep, type Ratings, type SavedReview } from "./history";
import { KeepAnswers } from "./KeepAnswers";
import { Reflection } from "./Reflection";

type Props = {
  answers: Answer[];
  exercise: string;
  turns: {
    label: string;
    title?: string;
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

export function Finish({
  answers,
  exercise,
  turns,
  initial,
  summaryByDefault,
  goBack,
  close,
}: Props) {
  const { language, explain, actions } = useI18n();
  const copy = progress[language];
  const { signalNotes } = copy;
  const notify = useNotice();
  const [index, select] = useState(initial);
  const [save, offer] = useState(summaryByDefault);
  const [reflect, showReflection] = useState(false);
  const [discard, ask] = useState(false);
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
  useEscape(!busy && !saved && !reflect, goBack);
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
  async function finish(
    shouldSave: boolean,
    selected: Answer,
    language: Partner["language"],
    conversation?: Benchmark,
  ) {
    if (lock.current) return;
    lock.current = true;
    report("");
    setBusy(true);
    try {
      if (shouldSave && !saved) {
        await history.save(
          buildSave(exercise, language, selected, ratings, keep, conversation, review, others),
        );
        setSaved(true);
      }
      await close();
      if (shouldSave)
        notify({
          id: "history",
          message: (language) => progress[language].saved,
          action: "progress",
        });
    } catch (e) {
      ask(false);
      report(nativeError(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  if (reflect)
    return (
      <Reflection
        initial={ratings}
        note={keep.note}
        cancel={() => showReflection(false)}
        done={(next, note) => {
          rate(next);
          include({ ...keep, note });
          showReflection(false);
        }}
      />
    );
  return (
    <main className="page">
      <PageHeader step title={copy.finish} subtitle={turn.title} />
      <div className="review">
        {saved ? (
          error && <p role="status">{copy.saved}</p>
        ) : (
          <>
            <p className="hint">
              {save
                ? turn.conversation
                  ? copy.details(
                      benchmark[language].answers(turn.conversation.answers),
                      !!turn.conversation.assessment,
                    )
                  : copy.incomplete
                : copy.usage}
            </p>
            <fieldset
              disabled={busy}
              className="finish-options surface settings-group"
              aria-label={copy.options}
            >
              {!summaryByDefault && (
                <SettingSwitch label={copy.save} checked={save} onChange={offer} />
              )}
              {save && (
                <>
                  {answers.length > 1 && (
                    <label className="setting">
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
                  <KeepAnswers
                    answer={answer}
                    count={others.length + 1}
                    keep={keep}
                    include={include}
                  />
                  {review && (
                    <SettingSwitch
                      label={review.feedback ? copy.keepReview : copy.keepScene}
                      checked={!!keep.review}
                      onChange={(review) => include({ ...keep, review })}
                    />
                  )}
                  <div>
                    <ListRow
                      title={copy.reflection}
                      icon={NotebookPen}
                      detail={
                        keep.note?.trim() || Object.values(ratings).some(Boolean)
                          ? copy.added
                          : copy.optional
                      }
                      onSelect={() => showReflection(true)}
                    />
                  </div>
                </>
              )}
            </fieldset>
            {save && pending && <p role="status">{copy.checking}</p>}
            {save && answer.signal && answer.signal !== "usable" && (
              <p role="status">{signalNotes[answer.signal]}</p>
            )}
          </>
        )}
        {error && <p role="alert">{explain(error)}</p>}
        <div className="actions review-actions">
          {!saved && (
            <>
              <Button variant="link" disabled={busy} onClick={goBack}>
                <ChevronLeft />
                {copy.review}
              </Button>
              <Button disabled={busy} onClick={() => ask(true)}>
                {copy.discard}
              </Button>
            </>
          )}
          {(save || saved) && (
            <Button
              variant="primary"
              disabled={busy || (!saved && pending)}
              onClick={() => finish(true, answer, turn.language, turn.conversation)}
            >
              {saved ? copy.close : copy.saveFinish}
            </Button>
          )}
        </div>
      </div>
      {discard && (
        <Dialog title={copy.discardTitle} locked={busy} onClose={() => ask(false)}>
          <p>{copy.unsaved}</p>
          <div className="actions">
            <Button disabled={busy} onClick={() => ask(false)}>
              {actions.cancel}
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => finish(false, answer, turn.language)}
            >
              {copy.discard}
            </Button>
          </div>
        </Dialog>
      )}
    </main>
  );
}
