import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { PartnerSetup } from "../conversation/usePartnerSetup";
import { useI18n } from "../i18n/useI18n";
import { Button } from "./Button";
import { Dialog } from "./Dialog";

type KeyStep = "list" | "remove" | null;
type Props = {
  access: PartnerSetup["access"];
  manage: boolean;
  onRemove: () => void;
};

export function SavedKeys({ access, manage, onRemove }: Props) {
  const { actions, keyMessages: messages, explain } = useI18n();
  const { status, error, pending, busy, change } = access;
  const { name } = access.provider;
  const [step, show] = useState<KeyStep>(null);
  const [failure, report] = useState("");
  const cancel = useRef<HTMLButtonElement>(null);
  // Let showModal() pick Cancel even when the destructive control comes first.
  const focusCancel = useCallback((button: HTMLButtonElement | null) => {
    cancel.current = button;
    if (button) button.autofocus = true;
  }, []);
  const remove = useRef<HTMLButtonElement>(null);
  const previous = useRef<KeyStep>(null);
  const editing = pending === "replace" || pending === "remove";

  useLayoutEffect(() => {
    if (step === "list" && previous.current === "remove") remove.current?.focus();
    else if (step && !editing) cancel.current?.focus();
    previous.current = step;
  }, [step, editing]);

  function go(next: KeyStep) {
    report("");
    show(next);
  }

  function open() {
    if (!manage && status?.state !== "ready") void change("inspect");
    go("list");
  }

  async function edit(action: "replace" | "remove") {
    report("");
    if (!(await change(action, report))) return;
    go(null);
    if (action === "remove") onRemove();
  }

  const back = () => go(step === "remove" ? "list" : null);
  const hasKey = status && status.state !== "missing";
  return (
    <>
      <Button variant="link" aria-haspopup="dialog" disabled={busy} onClick={open}>
        {manage ? messages.manage : messages.title}
      </Button>
      {step && (
        <Dialog
          title={step === "remove" ? messages.removeTitle(name) : messages.title}
          locked={editing}
          onClose={back}
        >
          {pending === "inspect" ? (
            <p role="status">{messages.checking}</p>
          ) : status?.state === "missing" ? (
            <p role="status">{messages.empty}</p>
          ) : !status ? (
            error && <p role="alert">{explain(error)}</p>
          ) : step === "remove" ? (
            <p>
              {messages.removePartner(name)} {messages.localOnly}
            </p>
          ) : (
            <div className="bar flex-wrap">
              <div>
                <p>{messages.label(name)}</p>
                <p className="hint">{messages.saved}</p>
              </div>
              <Button
                ref={remove}
                variant="link"
                className="remove-key"
                disabled={busy}
                onClick={() => go("remove")}
              >
                {messages.removeLabel(name)}
              </Button>
            </div>
          )}
          {failure && <p role="alert">{explain(failure)}</p>}
          <div className="actions">
            <Button ref={focusCancel} disabled={editing} onClick={back}>
              {actions.cancel}
            </Button>
            {step === "remove" ? (
              <Button variant="danger" disabled={editing} onClick={() => edit("remove")}>
                {messages.confirm}
              </Button>
            ) : hasKey ? (
              <Button
                variant="primary"
                aria-haspopup="dialog"
                disabled={busy}
                onClick={() => edit("replace")}
              >
                {messages.replaceLabel(name)}
              </Button>
            ) : !status && error ? (
              <Button variant="primary" disabled={busy} onClick={() => change("inspect")}>
                {messages.retry}
              </Button>
            ) : null}
          </div>
        </Dialog>
      )}
    </>
  );
}
