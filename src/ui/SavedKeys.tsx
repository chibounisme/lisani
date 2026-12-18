import { ChevronDown, ChevronRight, KeyRound } from "lucide-react";
import { type KeyboardEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { useI18n } from "../i18n/useI18n";
import { useOpenAIKey } from "../openai/Access";
import { useEscape } from "./useEscape";

export type KeyStep = "list" | "remove" | null;
export type KeyPanel = { step: KeyStep; show: (step: KeyStep) => void };

export function SavedKeys({ partner = false, keys }: { partner?: boolean; keys?: KeyPanel }) {
  const { actions, keyMessages: messages, explain } = useI18n();
  const { status, error, pending, busy, change } = useOpenAIKey();
  const [local, setLocal] = useState<KeyStep>(null);
  const { step, show } = keys ?? { step: local, show: setLocal };
  const [failure, report] = useState("");
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const remove = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const previous = useRef<KeyStep>(null);
  const editing = pending === "replace" || pending === "remove";
  const add = partner && status?.state === "missing";

  useLayoutEffect(() => {
    if (step) {
      const target = step === "remove" ? cancel : previous.current === "remove" ? remove : panel;
      target.current?.focus();
      panel.current?.scrollIntoView({ block: "nearest" });
    } else if (previous.current) trigger.current?.focus();
    previous.current = step;
  }, [step]);

  useLayoutEffect(() => {
    if (failure && document.activeElement === panel.current) cancel.current?.focus();
  }, [failure]);

  function go(next: KeyStep) {
    report("");
    show(next);
  }

  useEscape(!!keys && step === "remove", () => {
    if (!editing) go("list");
  });

  function toggle() {
    if (step) return go(null);
    if (add) return void change("add");
    if (!partner && status?.state !== "ready" && !(status?.state === "saved" && error))
      void change("inspect");
    go("list");
  }

  function handleEscape(event: KeyboardEvent) {
    if (!step || event.key !== "Escape" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (!editing && !event.repeat) go(step === "remove" ? "list" : null);
  }

  async function edit(action: "replace" | "remove") {
    panel.current?.focus();
    report("");
    if (await change(action, report)) go(null);
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={partner ? (add ? "secondary" : "link") : "setting"}
        aria-expanded={add ? undefined : !!step}
        aria-controls={step ? id : undefined}
        aria-haspopup={add ? "dialog" : undefined}
        disabled={partner ? busy : editing}
        onClick={toggle}
        onKeyDown={handleEscape}
      >
        {partner ? (
          add ? (
            <>
              <KeyRound /> {messages.add}
            </>
          ) : (
            messages.manage
          )
        ) : (
          <>
            {messages.title} {step ? <ChevronDown /> : <ChevronRight />}
          </>
        )}
      </button>
      {step && (
        <section
          className="saved-keys"
          aria-label={messages.title}
          id={id}
          ref={panel}
          tabIndex={-1}
          onKeyDown={handleEscape}
        >
          {pending === "inspect" ? (
            <p role="status">{messages.checking}</p>
          ) : status?.state === "missing" ? (
            <p role="status">{messages.empty}</p>
          ) : !status ? (
            error && (
              <>
                <p role="alert">{explain(error)}</p>
                <button type="button" className="secondary" onClick={() => change("inspect")}>
                  {messages.retry}
                </button>
              </>
            )
          ) : step === "remove" ? (
            <fieldset className="grid gap-2">
              <legend>{messages.removeTitle}</legend>
              <p>
                {messages.removePartner} {messages.localOnly}
              </p>
              <div className="actions">
                <button
                  ref={cancel}
                  type="button"
                  className="secondary"
                  disabled={editing}
                  onClick={() => go("list")}
                >
                  {actions.cancel}
                </button>
                <button
                  type="button"
                  className="primary danger"
                  disabled={editing}
                  onClick={() => edit("remove")}
                >
                  {messages.confirm}
                </button>
              </div>
            </fieldset>
          ) : (
            <div className="grid gap-2">
              {!partner && <strong>OpenAI</strong>}
              <div className="actions">
                <button
                  type="button"
                  className="secondary"
                  aria-label={messages.replaceLabel}
                  aria-haspopup="dialog"
                  disabled={busy}
                  onClick={() => edit("replace")}
                >
                  {messages.replace}
                </button>
                <button
                  ref={remove}
                  type="button"
                  className="quiet remove-key"
                  aria-label={messages.removeLabel}
                  disabled={busy}
                  onClick={() => go("remove")}
                >
                  {messages.remove}
                </button>
              </div>
            </div>
          )}
          {failure && <p role="alert">{explain(failure)}</p>}
        </section>
      )}
    </>
  );
}
