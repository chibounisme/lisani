import { Check } from "lucide-react";
import { ProviderLink } from "../conversation/ProviderLink";
import { useI18n } from "../i18n/useI18n";
import { useOpenAIKey } from "../openai/Access";
import { type KeyPanel, SavedKeys } from "./SavedKeys";

export function ProviderKey({ keys }: { keys?: KeyPanel }) {
  const { keyMessages: messages, explain } = useI18n();
  const { status, busy, error, change } = useOpenAIKey();
  const saved = status && status.state !== "missing";
  return (
    <div className="provider-key">
      <div className="setting">
        <div className="key-label">
          <strong>{messages.label}</strong>
          {saved ? (
            <p role="status" className="key-saved">
              <Check />
              {messages.saved}
            </p>
          ) : status ? (
            <ProviderLink page="openai">{messages.get}</ProviderLink>
          ) : (
            busy && <p role="status">{messages.checking}</p>
          )}
        </div>
        {status && <SavedKeys partner keys={keys} />}
      </div>
      {error && (
        <div className="actions">
          <p role="alert">{explain(error)}</p>
          {(!status || status.state === "saved") && (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                keys?.show(null);
                void change("inspect");
              }}
            >
              {messages.retry}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
