import { ChevronDown } from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { actions } from "../i18n/messages";
import { EnglishModel } from "../settings/EnglishModel";
import { keyboardScroll } from "../ui/keyboardScroll";
import { useEscape } from "../ui/useEscape";
import { CompareTranscript } from "./CompareTranscript";
import type { Answer } from "./useAnswers";

function focus(field: HTMLTextAreaElement | null) {
  field?.focus();
}

export function Transcript({
  answer,
  change,
  provider,
  editing,
  edit,
}: {
  answer: Answer;
  change: (patch: Partial<Answer>) => void;
  provider: boolean;
  editing: boolean;
  edit: (active: boolean) => void;
}) {
  const [expanded, expand] = useState(false);
  const [draft, setDraft] = useState("");
  const opener = useRef<HTMLButtonElement>(null);
  function endEdit() {
    flushSync(() => {
      setDraft("");
      edit(false);
    });
    opener.current?.focus();
  }
  useEscape(editing, endEdit);
  function begin() {
    expand(true);
    setDraft(answer.text);
    edit(true);
  }

  function save(text: string, source: "provider" | "speaker") {
    change({
      text: text.trim(),
      pending: answer.pending && !answer.delivery,
      source,
      segments: [],
      missingModelAt: undefined,
      message: answer.delivery ? undefined : answer.message,
    });
    if (source === "speaker") endEdit();
  }
  const content = (
    <>
      {!editing && answer.text && (
        <p key={answer.text} ref={keyboardScroll} className="quotation" dir="auto">
          {answer.text}
        </p>
      )}
      <div className="chips">
        <button ref={opener} className="link" type="button" onClick={editing ? endEdit : begin}>
          {editing ? actions.cancel : answer.text ? "Edit transcript" : "Enter what you said"}
        </button>
        {!editing && provider && answer.take && answer.delivery && !answer.pending && (
          <CompareTranscript
            take={answer.take}
            original={answer.text}
            accept={(text) => save(text, "provider")}
          />
        )}
      </div>
      {editing && (
        <div className="transcript-editor">
          <label className="field">
            What you said
            <textarea
              ref={focus}
              dir="auto"
              maxLength={12000}
              rows={4}
              aria-describedby="correction-hint"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <div className="bar">
            <p className="hint" id="correction-hint">
              Your recording and timing stay the same.
            </p>
            <button type="button" className="primary" onClick={() => save(draft, "speaker")}>
              Use correction
            </button>
          </div>
        </div>
      )}
    </>
  );
  return (
    <>
      {answer.missingModelAt !== undefined && !answer.source ? (
        <>
          <button
            type="button"
            className="details-toggle"
            disabled={editing}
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
    </>
  );
}
