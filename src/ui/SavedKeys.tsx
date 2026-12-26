import { ChevronRight, KeyRound } from "lucide-react";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useI18n } from "../i18n/useI18n";
import { useOpenAIKey } from "../openai/Access";
import { Button } from "./Button";
import { Dialog } from "./Dialog";

export type KeyStep = "list" | "remove" | null;
export type KeyPanel = { step: KeyStep; show: (step: KeyStep) => void };

export function SavedKeys({ partner = false, keys }: { partner?: boolean; keys?: KeyPanel }) {
  const { actions, keyMessages: messages, explain } = useI18n();
  const { status, error, pending, busy, change } = useOpenAIKey();
  const [local, setLocal] = useState<KeyStep>(null);
  const { step, show } = keys ?? { step: local, show: setLocal };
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
  const add = partner && status?.state === "missing";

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
    if (add) return void change("add");
    if (!partner && status?.state !== "ready" && !(status?.state === "saved" && error))
      void change("inspect");
    go("list");
  }

  async function edit(action: "replace" | "remove") {
    report("");
    if (await change(action, report)) go(null);
  }

  const back = () => go(step === "remove" ? "list" : null);
  const hasKey = status && status.state !== "missing";
  return (
    <>
      {partner ? (
        <Button
          variant={add ? "secondary" : "link"}
          aria-haspopup="dialog"
          disabled={busy}
          onClick={open}
        >
          {add ? messages.add : messages.manage}
        </Button>
      ) : (
        <Button
          variant="plain"
          className="setting w-full"
          aria-haspopup="dialog"
          disabled={editing}
          onClick={open}
        >
          <KeyRound />
          <span className="flex-1 text-start">{messages.title}</span>
          <ChevronRight />
        </Button>
      )}
      {step && (
        <Dialog
          title={step === "remove" ? messages.removeTitle : messages.title}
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
              {messages.removePartner} {messages.localOnly}
            </p>
          ) : (
            <div className="bar flex-wrap">
              <div>
                <p>{messages.label}</p>
                <p className="hint">{messages.saved}</p>
              </div>
              <Button
                ref={remove}
                variant="link"
                className="remove-key"
                disabled={busy}
                onClick={() => go("remove")}
              >
                {messages.removeLabel}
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
                {messages.replaceLabel}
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
