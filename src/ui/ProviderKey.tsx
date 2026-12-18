import { Check } from "lucide-react";
import { ProviderLink } from "../conversation/ProviderLink";
import { keyMessages as messages } from "../i18n/messages";
import { useOpenAIKey } from "../openai/Access";
import { SavedKeys } from "./SavedKeys";

export function ProviderKey() {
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
        {status && <SavedKeys partner />}
      </div>
      {error && (
        <div className="actions">
          <p role="alert">{error}</p>
          {(!status || status.state === "saved") && (
            <button type="button" className="secondary" onClick={() => change("inspect")}>
              {messages.retry}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
