import { ChevronDown, ChevronRight, KeyRound } from "lucide-react";
import { type KeyboardEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { type Hosted, providers } from "../conversation/partners";
import { actions, keyMessages as messages } from "../i18n/messages";
import { useKeys } from "../openai/Access";

const hosted = ["openai", "gemini", "openrouter"] as const;
type Step = "list" | Hosted | null;

export function SavedKeys({ selected }: { selected?: Hosted }) {
  const { keys } = useKeys();
  const [step, show] = useState<Step>(null);
  const [failure, report] = useState<{ provider: Hosted; message: string }>();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const previous = useRef<Step>(null);
  const order = selected ? [selected, ...hosted.filter((p) => p !== selected)] : hosted;
  const entries = order.filter((provider) => {
    const { status, error } = keys[provider];
    return status ? status.state !== "missing" : !!error;
  });
  const checking = hosted.some((p) => keys[p].pending === "inspect");
  const editing = hosted.some((p) => keys[p].pending === "replace" || keys[p].pending === "remove");
  const add = selected && keys[selected].status?.state === "missing";
  const remove = step === "list" ? null : step;

  useLayoutEffect(() => {
    if (step) {
      const target =
        step !== "list"
          ? cancel.current
          : previous.current
            ? panel.current?.querySelector<HTMLButtonElement>(`[data-remove="${previous.current}"]`)
            : panel.current;
      target?.focus();
      panel.current?.scrollIntoView({ block: "nearest" });
    } else if (previous.current) trigger.current?.focus();
    previous.current = step;
  }, [step]);

  useLayoutEffect(() => {
    if (failure && document.activeElement === panel.current) cancel.current?.focus();
  }, [failure]);

  function go(next: Step) {
    report(undefined);
    show(next);
  }

  function toggle() {
    if (step) return go(null);
    if (selected && add) return void keys[selected].change("add");
    for (const key of Object.values(keys)) {
      if (key.status?.state === "ready" || (key.status?.state === "saved" && key.error)) continue;
      void key.change("inspect");
    }
    go("list");
  }

  function handleEscape(event: KeyboardEvent) {
    if (!step || event.key !== "Escape" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (!editing && !event.repeat) go(remove ? "list" : null);
  }

  async function edit(provider: Hosted, action: "replace" | "remove") {
    panel.current?.focus();
    report(undefined);
    if (await keys[provider].change(action, (message) => report({ provider, message }))) go(null);
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={selected ? (add ? "secondary" : "link") : "setting"}
        aria-expanded={add ? undefined : !!step}
        aria-controls={step ? id : undefined}
        aria-haspopup={add ? "dialog" : undefined}
        disabled={editing || !!(selected && keys[selected].busy)}
        onClick={toggle}
        onKeyDown={handleEscape}
      >
        {selected ? (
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
          {remove ? (
            <fieldset className="grid gap-2">
              <legend>{messages.removeTitle(providers[remove])}</legend>
              <p>
                {remove === "openai"
                  ? messages.removeOpenAI
                  : messages.removePartner(providers[remove])}{" "}
                {messages.localOnly}
              </p>
              {failure && <p role="alert">{failure.message}</p>}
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
                  onClick={() => edit(remove, "remove")}
                >
                  {messages.confirm}
                </button>
              </div>
            </fieldset>
          ) : (
            <>
              {checking && <p role="status">{messages.checking}</p>}
              {!checking && entries.length === 0 && <p role="status">{messages.empty}</p>}
              {entries.map((provider) => {
                const { status, error, busy, change } = keys[provider];
                const name = providers[provider];
                return (
                  <div key={provider} className="saved-key">
                    <div className="setting">
                      <div>
                        <strong>{name}</strong>
                        {status && provider === "openai" && <p>{messages.openaiUses}</p>}
                      </div>
                      {status ? (
                        <div className="actions">
                          <button
                            type="button"
                            className="secondary"
                            aria-label={messages.replaceLabel(name)}
                            aria-haspopup="dialog"
                            disabled={busy || editing}
                            onClick={() => edit(provider, "replace")}
                          >
                            {messages.replace}
                          </button>
                          <button
                            type="button"
                            className="quiet remove-key"
                            aria-label={messages.removeLabel(name)}
                            data-remove={provider}
                            disabled={busy || editing}
                            onClick={() => go(provider)}
                          >
                            {messages.remove}
                          </button>
                        </div>
                      ) : (
                        error && (
                          <button
                            type="button"
                            className="secondary"
                            onClick={() => change("inspect")}
                          >
                            {messages.retry}
                          </button>
                        )
                      )}
                    </div>
                    {!status && error && <p role="alert">{error}</p>}
                    {failure?.provider === provider && <p role="alert">{failure.message}</p>}
                  </div>
                );
              })}
            </>
          )}
        </section>
      )}
    </>
  );
}
