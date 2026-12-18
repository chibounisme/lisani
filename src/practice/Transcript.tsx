import { useRef, useState } from "react";
import { actions } from "../i18n/messages";
import { keyboardScroll } from "../ui/keyboardScroll";
import { useEscape } from "../ui/useEscape";
import type { Answer } from "./useAnswers";

function focus(field: HTMLTextAreaElement | null) {
  field?.focus({ preventScroll: true });
  field?.closest("section")?.scrollIntoView({ block: "nearest" });
}

export function Transcript({
  answer,
  change,
  editing,
  edit,
}: {
  answer: Answer;
  change: (patch: Partial<Answer>) => void;
  editing: boolean;
  edit: (active: boolean) => void;
}) {
  const [draft, setDraft] = useState("");
  const opener = useRef<HTMLButtonElement>(null);
  function endEdit() {
    setDraft("");
    edit(false);
    opener.current?.focus();
  }
  useEscape(editing, endEdit);

  function begin() {
    setDraft(answer.text);
    edit(true);
  }

  function save() {
    change({
      text: draft.trim(),
      pending: false,
      corrected: true,
      segments: [],
      message: undefined,
    });
    endEdit();
  }
  return (
    <section className="transcript">
      <h3>{answer.corrected ? "Your wording" : "English transcript"}</h3>
      {!editing && answer.text && (
        <p key={answer.text} ref={keyboardScroll} className="quotation" dir="auto">
          {answer.text}
        </p>
      )}
      {editing && (
        <>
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
          <p className="hint" id="correction-hint">
            A correction clears the AI assessment for this conversation. The recording stays the
            same.
          </p>
        </>
      )}
      <div className="actions justify-end">
        <button
          ref={opener}
          className={editing ? "secondary" : "link"}
          type="button"
          onClick={editing ? endEdit : begin}
        >
          {editing ? actions.cancel : answer.text ? "Edit transcript" : "Enter what you said"}
        </button>
        {editing && (
          <button type="button" className="primary" onClick={save}>
            Use correction
          </button>
        )}
      </div>
    </section>
  );
}
