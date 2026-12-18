import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Benchmark } from "../conversation/benchmark";
import type { Partner } from "../conversation/partners";
import { audio, explain } from "../desktop";
import { format } from "../i18n/format";
import type { Answer } from "../practice/useAnswers";
import { useNotice } from "../ui/Notices";
import { PageHeader } from "../ui/PageHeader";
import { stopSpeaking } from "../ui/ReadAloud";
import { useEscape } from "../ui/useEscape";
import {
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
  exercise: string;
  turns: {
    label: string;
    language: Partner["language"];
    conversation?: Benchmark;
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
    stopSpeaking();
    void audio.stop().catch((cause) => report(explain(cause)));
  }, []);
  const answer = answers[index];
  const turn = turns[index];
  if (!answer || !turn) return null;
  const pending = answer.pending || turn.pending;
  async function finish(selected: Answer, language: Partner["language"], conversation?: Benchmark) {
    if (lock.current) return;
    lock.current = true;
    report("");
    setBusy(true);
    try {
      if (save && !saved) {
        await history.save(buildSave(exercise, language, selected, ratings, keep, conversation));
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
              Save a summary on this device
            </label>
            {save ? (
              <>
                <p className="hint" id="save-details">
                  {turn.conversation ? (
                    <>
                      Includes conversation measurements for{" "}
                      {format.count(turn.conversation.answers)}{" "}
                      {turn.conversation.answers === 1 ? "answer" : "answers"}, partner settings
                      {turn.conversation.assessment ? " and AI ratings" : ""}.{" "}
                    </>
                  ) : (
                    "This answer has no completed exchange. "
                  )}
                  Saves timing and your ratings for the selected answer. Only its recording or text
                  can be kept.
                </p>
                {answers.length > 1 && (
                  <label className="keep-take">
                    Answer to keep
                    <select value={index} onChange={(e) => select(Number(e.target.value))}>
                      {answers.map((a, i) => (
                        <option value={i} key={a.take.id}>
                          {turns[i]?.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {pending && <p role="status">Checking the recording…</p>}
                {answer.signal && answer.signal !== "usable" && (
                  <p role="status">{signalNotes[answer.signal]}</p>
                )}
                <label className="check">
                  <input
                    type="checkbox"
                    checked={!!keep.audio}
                    onChange={(e) => include({ ...keep, audio: e.target.checked })}
                  />
                  Keep this recording{answer.bookmark !== undefined && " and marked moment"}
                </label>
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
                  <summary>Your ratings and note</summary>
                  {selfRatings.map((area) => (
                    <label key={area} className="rating">
                      {questions[area]}
                      <select
                        value={ratings[area] ?? ""}
                        onChange={(e) => rate({ [area]: Number(e.target.value) || undefined })}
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
                No practice will be saved to Progress. Usage keeps separate API statistics.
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
            className={save ? "primary prominent" : "primary danger"}
            disabled={busy || (!saved && save && pending)}
            onClick={() => finish(answer, turn.language, turn.conversation)}
          >
            <Check />
            {saved ? "Close practice" : save ? "Save and finish" : "Finish without saving"}
          </button>
        </div>
      </div>
    </main>
  );
}
