import { useState } from "react";
import { actions } from "../i18n/messages";
import { Dialog } from "../ui/Dialog";
import { keyboardScroll } from "../ui/keyboardScroll";
import { CompareTranscript } from "./CompareTranscript";
import type { Answer } from "./useAnswers";

export function Transcript({
  answer,
  change,
  compact = false,
  provider,
  review,
}: {
  answer: Answer;
  change: (patch: Partial<Answer>) => void;
  compact?: boolean;
  provider: boolean;
  review?: "folded" | "expanded";
}) {
  const [draft, setDraft] = useState<string | null>(null);
  function save(text: string, source: "provider" | "speaker") {
    change({
      text: text.trim(),
      pending: answer.pending && !answer.delivery,
      source,
      segments: [],
      missingModelAt: undefined,
      message: answer.delivery ? undefined : answer.message,
    });
    setDraft(null);
  }
  const content = (
    <>
      {!compact && answer.text && (
        <p key={answer.text} ref={keyboardScroll} className="quotation" dir="auto">
          {answer.text}
        </p>
      )}
      <div className="chips">
        <button className="link" type="button" onClick={() => setDraft(answer.text)}>
          {answer.text
            ? answer.source || !answer.take
              ? "Edit transcript"
              : "Misheard me"
            : "Enter what you said"}
        </button>
        {provider && answer.take && answer.delivery && !answer.pending && (
          <CompareTranscript
            take={answer.take}
            original={answer.text}
            accept={(text) => save(text, "provider")}
          />
        )}
      </div>
    </>
  );
  return (
    <>
      {review === "folded" ? (
        <details className="transcript-fold">
          <summary>Check transcript</summary>
          <div className="transcript">{content}</div>
        </details>
      ) : review === "expanded" ? (
        <section className="transcript glass">
          <h3>
            {answer.source === "provider"
              ? "OpenAI transcript"
              : answer.source === "speaker"
                ? "Your wording"
                : answer.take
                  ? "English transcript"
                  : "Your answer"}
          </h3>
          {content}
        </section>
      ) : (
        content
      )}
      {draft !== null && (
        <Dialog title="Correct the transcript" onClose={() => setDraft(null)}>
          <p>The words change. Your recording and its timing stay the same.</p>
          <label className="field">
            What you said
            <textarea
              dir="auto"
              maxLength={12000}
              rows={5}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <div className="actions">
            <button type="button" className="secondary" onClick={() => setDraft(null)}>
              {actions.cancel}
            </button>
            <button type="button" className="primary" onClick={() => save(draft, "speaker")}>
              Use correction
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
