import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { audio, explain } from "../desktop";
import { takeLabel } from "../i18n/messages";
import type { Exercise } from "../practice/exercises";
import type { Answer } from "../practice/useAnswers";
import { Dialog } from "../ui/Dialog";
import { useNotice } from "../ui/Notices";
import { stopSpeaking } from "../ui/ReadAloud";
import {
  areas,
  buildSave,
  history,
  type Keep,
  levels,
  questions,
  type Ratings,
  signalNotes,
} from "./history";

type Props = {
  answers: Answer[];
  exercise: Pick<Exercise, "id">;
  turns?: { label: string; id: string; pending: boolean; english?: boolean }[];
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
  const notify = useNotice();
  const [index, select] = useState(initial);
  const [save, offer] = useState(summaryByDefault);
  const [choices, setChoices] = useState<Record<number, Keep>>({});
  const [reflections, setReflections] = useState<Record<number, Ratings>>({});
  const keep = choices[index] ?? {};
  const ratings = reflections[index] ?? {};
  const include = (choice: Keep) => setChoices({ ...choices, [index]: choice });
  const rate = (values: Ratings) => setReflections({ ...reflections, [index]: values });
  const [error, report] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    stopSpeaking();
    void audio.stop().catch((cause) => report(explain(cause)));
  }, []);
  const answer = answers[index];
  if (!answer) return null;
  const turn = turns?.[index];
  const pending = answer.pending || turn?.pending;
  async function finish(selected: Answer) {
    if (lock.current) return;
    lock.current = true;
    report("");
    setBusy(true);
    try {
      if (save && !saved) {
        const id = turn?.id ?? exercise.id;
        await history.save(
          buildSave(id, !!selected.followUp, selected, ratings, keep, turn?.english),
        );
        setSaved(true);
      }
      await close();
      if (save) notify({ id: "history", message: "Saved to Progress.", action: "progress" });
    } catch (e) {
      report(explain(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Dialog title="Finish practice" locked={busy || saved} onClose={goBack}>
      {saved ? (
        error && <p role="status">Saved to Progress.</p>
      ) : (
        <fieldset disabled={busy} className="finish-options" aria-label="Save options">
          <label className="check">
            <input
              type="checkbox"
              checked={save}
              aria-describedby="save-details"
              onChange={(e) => offer(e.target.checked)}
            />
            Save a summary on this device
          </label>
          {save ? (
            <>
              <p className="hint" id="save-details">
                {answer.take
                  ? "Includes the exercise, available measurements and your ratings."
                  : "Includes the exercise and your ratings."}
                {answers.length > 1 && " Other takes are discarded."}
              </p>
              {answers.length > 1 && (
                <label className="keep-take">
                  Take to keep
                  <select value={index} onChange={(e) => select(Number(e.target.value))}>
                    {answers.map((a, i) => {
                      const label = turns?.[i]?.label ?? takeLabel(i, answers);
                      return (
                        <option value={i} key={a.take?.id ?? label}>
                          {label}
                        </option>
                      );
                    })}
                  </select>
                </label>
              )}
              {pending && <p role="status">Checking the recording…</p>}
              {answer.signal && answer.signal !== "usable" && (
                <p role="status">{signalNotes[answer.signal]}</p>
              )}
              {answer.take && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={!!keep.audio}
                    onChange={(e) => include({ ...keep, audio: e.target.checked })}
                  />
                  Keep this recording{answer.bookmark !== undefined && " and marked moment"}
                </label>
              )}
              {answer.text && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={!!keep.text}
                    onChange={(e) => include({ ...keep, text: e.target.checked })}
                  />
                  Keep the text of this answer
                </label>
              )}
              <details>
                <summary>Reflect on this answer</summary>
                {areas.map((area) => (
                  <label className="rating" key={area}>
                    {questions[area]}
                    <select
                      value={ratings[area] ?? ""}
                      onChange={(e) =>
                        rate({ ...ratings, [area]: Number(e.target.value) || undefined })
                      }
                    >
                      <option value="">Skip</option>
                      {levels.map((level, i) => (
                        <option key={level} value={i + 1}>
                          {level}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                <label className="field">
                  Save a private note (optional)
                  <textarea
                    dir="auto"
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
              All takes, text and measurements will be discarded.
            </p>
          )}
        </fieldset>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        {!saved && (
          <button type="button" disabled={busy} className="secondary" onClick={goBack}>
            Back to review
          </button>
        )}
        <button
          type="button"
          className={save ? "primary" : "primary danger"}
          disabled={busy || (!saved && save && pending)}
          onClick={() => finish(answer)}
        >
          <Check />
          {saved ? "Close practice" : save ? "Save and finish" : "Finish without saving"}
        </button>
      </div>
    </Dialog>
  );
}
