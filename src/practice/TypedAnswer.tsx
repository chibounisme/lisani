import { useEffect, useRef, useState } from "react";
import { actions } from "../i18n/messages";
import { Dialog } from "../ui/Dialog";

export function TypedAnswer({
  close,
  submit,
}: {
  close: () => void;
  submit: (text: string) => void;
}) {
  const [typed, setTyped] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => field.current?.focus(), []);
  return (
    <Dialog title="Answer without recording" onClose={close}>
      <label className="field">
        What you said (optional)
        <textarea
          ref={field}
          dir="auto"
          rows={4}
          maxLength={4000}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
      </label>
      <div className="actions">
        <button type="button" className="secondary" onClick={close}>
          {actions.cancel}
        </button>
        <button type="button" className="primary" onClick={() => submit(typed.trim())}>
          {actions.continue}
        </button>
      </div>
    </Dialog>
  );
}
