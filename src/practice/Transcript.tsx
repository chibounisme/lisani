import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { actions } from "../i18n/messages";
import { EnglishModel } from "../settings/EnglishModel";
import { Dialog } from "../ui/Dialog";
import { keyboardScroll } from "../ui/keyboardScroll";
import { CompareTranscript } from "./CompareTranscript";
import type { Answer } from "./useAnswers";

export function Transcript({
  answer,
  change,
  provider,
}: {
  answer: Answer;
  change: (patch: Partial<Answer>) => void;
  provider: boolean;
}) {
  const [expanded, expand] = useState(false);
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
      {answer.text && (
        <p key={answer.text} ref={keyboardScroll} className="quotation" dir="auto">
          {answer.text}
        </p>
      )}
      <div className="chips">
        <button className="link" type="button" onClick={() => setDraft(answer.text)}>
          {answer.text ? "Edit transcript" : "Enter what you said"}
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
      {answer.missingModelAt !== undefined && !answer.source ? (
        <>
          <button
            type="button"
            className="details-toggle"
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
          >
            <ChevronDown /> Add a transcript
          </button>
          {expanded && (
            <div className="optional-transcript">
              {content}
              <EnglishModel compact />
            </div>
          )}
        </>
      ) : (
        <section className="transcript">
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
      )}
      {draft !== null && (
        <Dialog title="Correct the transcript" onClose={() => setDraft(null)}>
          <p>Your recording and timing stay the same.</p>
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
