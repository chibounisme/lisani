import { useState } from "react";
import { useI18n } from "../../i18n/useI18n";
import { update } from "../../records/archive";
import type { Call } from "../../records/call";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { replay } from "../messages";
import { detail } from "./messages";

const options = ["easy", "mixed", "hard"] as const;

export function Reflection({ call, close }: { call: Call; close: () => void }) {
  const { language, actions, fieldDirection, ease: labels } = useI18n();
  const copy = detail[language].reflection;
  const [ease, choose] = useState(call.ease);
  const [reflection, edit] = useState(call.reflection ?? "");
  return (
    <Dialog title={copy.prompt} onClose={close}>
      <p className="hint">{copy.private}</p>
      <div className="actions">
        {options.map((value) => (
          <Button
            key={value}
            aria-pressed={value === ease}
            variant={value === ease ? "primary" : "secondary"}
            onClick={() => choose(value === ease ? undefined : value)}
          >
            {labels[value]}
          </Button>
        ))}
      </div>
      <label className="field">
        {copy.note}
        <textarea
          rows={4}
          dir={fieldDirection(reflection)}
          value={reflection}
          maxLength={4000}
          onChange={(e) => edit(e.target.value)}
        />
      </label>
      <div className="actions">
        <Button onClick={close}>{actions.cancel}</Button>
        <Button
          variant="primary"
          onClick={() => {
            void update(call.id, { ease, reflection: reflection.trim() || undefined });
            close();
          }}
        >
          {replay[language].save}
        </Button>
      </div>
    </Dialog>
  );
}
