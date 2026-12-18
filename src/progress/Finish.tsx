import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { audio, explain } from "../desktop";
import type { Answer } from "../practice/useAnswers";
import { useNotice } from "../ui/Notices";
import { PageHeader } from "../ui/PageHeader";
import { stopSpeaking } from "../ui/ReadAloud";
import { useEscape } from "../ui/useEscape";
import {
  buildSave,
  hasSummary,
  history,
  type Keep,
  levels,
  questions,
  type Ratings,
  signalNotes,
} from "./history";

type Props = {
  answers: Answer[];
  turns: { label: string; id: string; pending: boolean; english: boolean }[];
  initial: number;
  summaryByDefault: boolean;
  goBack: () => void;
  close: () => Promise<void>;
};

export function Finish({ answers, turns, initial, summaryByDefault, goBack, close }: Props) {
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
  useEscape(!busy && !saved, goBack);
  useEffect(() => {
    stopSpeaking();
    void audio.stop().catch((cause) => report(explain(cause)));
  }, []);
  const answer = answers[index];
  const turn = turns[index];
  if (!answer || !turn) return null;
  const pending = answer.pending || turn.pending;
  const keeping = save && hasSummary(answer, ratings, keep);
  async function finish(selected: Answer, id: string, english: boolean) {
    if (lock.current) return;
    lock.current = true;
    report("");
    setBusy(true);
    try {
      if (keeping && !saved) {
        await history.save(buildSave(id, !!selected.followUp, selected, ratings, keep, english));
        setSaved(true);
      }
      await close();
      if (keeping) notify({ id: "history", message: "Saved to Progress.", action: "progress" });
    } catch (e) {
      report(explain(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <main className="page">
      <PageHeader step title="Finish practice" />
      <div className="surface review">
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
              {answer.take ? "Save a summary on this device" : "Show save options"}
            </label>
            {save ? (
              <>
                <p className="hint" id="save-details">
                  {answer.take
                    ? "Includes timing and any ratings."
                    : "Choose text, a note or a rating to save."}
                  {answers.length > 1 && " Other answers are discarded."}
                </p>
                {answers.length > 1 && (
                  <label className="keep-take">
                    Answer to keep
                    <select value={index} onChange={(e) => select(Number(e.target.value))}>
                      {answers.map((a, i) => {
                        const label = turns[i]?.label;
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
                    Keep answer text
                  </label>
                )}
                <details>
                  <summary>Rating and note</summary>
                  <label className="rating">
                    {questions.clarity}
                    <select
                      value={ratings.clarity ?? ""}
                      onChange={(e) => rate({ clarity: Number(e.target.value) || undefined })}
                    >
                      <option value="">Skip</option>
                      {levels.map((level, i) => (
                        <option key={level} value={i + 1}>
                          {level}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    Private note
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
                Nothing from this session will be saved.
              </p>
            )}
          </fieldset>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="actions review-actions">
          {!saved && (
            <button type="button" disabled={busy} className="secondary" onClick={goBack}>
              Back to review
            </button>
          )}
          <button
            type="button"
            className={keeping ? "primary prominent" : "primary danger"}
            disabled={busy || (!saved && keeping && pending)}
            onClick={() => finish(answer, turn.id, turn.english)}
          >
            <Check />
            {saved ? "Close practice" : keeping ? "Save and finish" : "Finish without saving"}
          </button>
        </div>
      </div>
    </main>
  );
}
