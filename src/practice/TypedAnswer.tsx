import { ArrowUpRight } from "lucide-react";
import { useState } from "react";
import { Dialog } from "../ui/Dialog";

export function TypedAnswer({
  close,
  submit,
}: {
  close: () => void;
  submit: (text: string) => void;
}) {
  const [typed, setTyped] = useState("");
  return (
    <Dialog title="Practise without recording" onClose={close}>
      <p>Say your answer aloud. The microphone stays off.</p>
      <label className="field">
        What you said (optional)
        <textarea
          dir="auto"
          rows={4}
          maxLength={4000}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
      </label>
      <div className="actions">
        <button type="button" className="secondary" onClick={close}>
          Cancel
        </button>
        <button type="button" className="primary" onClick={() => submit(typed.trim())}>
          Continue
          <ArrowUpRight />
        </button>
      </div>
    </Dialog>
  );
}
