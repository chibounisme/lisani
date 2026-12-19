import { useRef, useState } from "react";
import { review } from "../i18n/review";
import { useI18n } from "../i18n/useI18n";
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
  const { language, actions, fieldDirection } = useI18n();
  const copy = review[language];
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
      moments: answer.moments?.filter((m) => m.kind === "pause"),
      message: undefined,
    });
    endEdit();
  }
  return (
    <section className="transcript">
      <h3>{answer.corrected ? copy.wording : copy.transcript}</h3>
      {!editing && answer.text && (
        <p key={answer.text} ref={keyboardScroll} className="quotation" dir="auto">
          {answer.text}
        </p>
      )}
      {editing && (
        <>
          <label className="field">
            {copy.said}
            <textarea
              ref={focus}
              dir={fieldDirection(draft)}
              maxLength={12000}
              rows={4}
              aria-describedby="correction-hint"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <p className="hint" id="correction-hint">
            {copy.correctionHint}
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
          {editing ? actions.cancel : answer.text ? copy.edit : copy.enter}
        </button>
        {editing && (
          <button type="button" className="primary" onClick={save}>
            {copy.correct}
          </button>
        )}
      </div>
    </section>
  );
}
