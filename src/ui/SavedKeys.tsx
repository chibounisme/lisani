import { useState } from "react";
import { type Hosted, providers } from "../conversation/partners";
import { actions, keyMessages as messages } from "../i18n/messages";
import type { KeyAccess } from "../openai/Access";
import { Dialog } from "./Dialog";

const hosted = ["openai", "gemini", "openrouter"] as const;

type Props = {
  keys: Record<Hosted, KeyAccess>;
  selected: Hosted | "all";
  close: () => void;
};

export function SavedKeys({ keys, selected, close }: Props) {
  const [remove, ask] = useState<Hosted | null>(null);
  const [failure, report] = useState<{ provider: Hosted; message: string }>();
  const order = selected === "all" ? hosted : [selected, ...hosted.filter((p) => p !== selected)];
  const entries = order.filter((provider) => {
    const { status, error } = keys[provider];
    return status ? status.state !== "missing" : !!error;
  });
  const checking = hosted.some((p) => keys[p].pending === "inspect");
  const editing = hosted.some((p) => keys[p].pending === "replace" || keys[p].pending === "remove");

  function confirm(provider: Hosted | null) {
    report(undefined);
    ask(provider);
  }

  async function edit(provider: Hosted, action: "replace" | "remove") {
    report(undefined);
    if (await keys[provider].change(action, (message) => report({ provider, message }))) close();
  }

  return (
    <>
      {/* Close the confirmation first so the list can return focus to its opener. */}
      {remove && (
        <Dialog
          title={messages.removeTitle(providers[remove])}
          locked={editing}
          onClose={() => confirm(null)}
        >
          <p>
            {remove === "openai"
              ? messages.removeOpenAI
              : messages.removePartner(providers[remove])}{" "}
            {messages.localOnly}
          </p>
          {failure && <p role="alert">{failure.message}</p>}
          <div className="actions">
            <button
              type="button"
              className="secondary"
              disabled={editing}
              onClick={() => confirm(null)}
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
        </Dialog>
      )}
      <Dialog title={messages.title} locked={editing} onClose={close}>
        <div className="saved-keys">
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
                        disabled={busy || editing}
                        onClick={() => edit(provider, "replace")}
                      >
                        {messages.replace}
                      </button>
                      <button
                        type="button"
                        className="quiet remove-key"
                        aria-label={messages.removeLabel(name)}
                        disabled={busy || editing}
                        onClick={() => confirm(provider)}
                      >
                        {messages.remove}
                      </button>
                    </div>
                  ) : (
                    error && (
                      <button type="button" className="secondary" onClick={() => change("inspect")}>
                        {messages.retry}
                      </button>
                    )
                  )}
                </div>
                {!status && error && <p role="alert">{error}</p>}
                {!remove && failure?.provider === provider && <p role="alert">{failure.message}</p>}
              </div>
            );
          })}
        </div>
      </Dialog>
    </>
  );
}
