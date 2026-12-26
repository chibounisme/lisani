import { Pencil } from "lucide-react";
import { useState } from "react";
import { useI18n } from "../../i18n/useI18n";
import { correct, validText } from "../../insights/review/corrections";
import type { Turn } from "../../records/call";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { replay } from "../messages";

export function Edit({ id, turn, pause }: { id: string; turn: Turn; pause: () => void }) {
  const { language, fieldDirection, actions } = useI18n();
  const text = replay[language];
  const [draft, write] = useState<string>();
  const close = () => write(undefined);
  const valid = draft !== undefined && (validText(draft) || draft === turn.original);
  const changed = draft?.trim() !== turn.text;
  return (
    <>
      <Button
        variant="quiet"
        onClick={() => {
          pause();
          write(turn.text);
        }}
      >
        <Pencil />
        {text.edit}
      </Button>
      {draft !== undefined && (
        <Dialog title={text.editTitle} onClose={close}>
          <label className="field">
            {text.transcript}
            <textarea
              rows={5}
              dir={fieldDirection(draft)}
              value={draft}
              onChange={(e) => write(e.target.value)}
            />
          </label>
          {turn.original !== undefined && (
            <Button variant="link" onClick={() => write(turn.original)}>
              {text.revert}
            </Button>
          )}
          <p className="hint">{text.editHelp}</p>
          {!valid && !!draft.trim() && <p role="alert">{text.issue}</p>}
          <div className="actions">
            <Button onClick={close}>{actions.cancel}</Button>
            <Button
              variant="primary"
              disabled={!valid || !changed}
              onClick={() => {
                void correct(id, turn, draft);
                close();
              }}
            >
              {text.save}
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
