import { useState } from "react";
import { Dialog } from "../ui/Dialog";
import type { Answer } from "./useAnswers";

export function Transcript({
  answer,
  change,
  compact = false,
}: {
  answer: Answer;
  change: (patch: Partial<Answer>) => void;
  compact?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  function save() {
    if (draft === null) return;
    change({
      text: draft.trim(),
      pending: false,
      corrected: true,
      segments: [],
      message: answer.delivery ? undefined : answer.message,
    });
    setDraft(null);
  }
  return (
    <>
      {!compact && answer.text && <p className="quotation">{answer.text}</p>}
      <button className="link" type="button" onClick={() => setDraft(answer.text)}>
        {answer.text
          ? answer.corrected || !answer.take
            ? "Edit transcript"
            : "Misheard me"
          : "Enter what you said"}
      </button>
      {draft !== null && (
        <Dialog title="Correct the transcript" onClose={() => setDraft(null)}>
          <p>The words change. Your recording and its timing stay the same.</p>
          <label className="field">
            What you said
            <textarea
              maxLength={12000}
              rows={5}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <div className="actions">
            <button type="button" className="secondary" onClick={() => setDraft(null)}>
              Cancel
            </button>
            <button type="button" className="primary" onClick={save}>
              Use correction
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
