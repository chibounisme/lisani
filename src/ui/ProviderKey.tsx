import { Check } from "lucide-react";
import { ProviderLink } from "../conversation/ProviderLink";
import { type Hosted, providers } from "../conversation/partners";
import { keyMessages as messages } from "../i18n/messages";
import { useKeys } from "../openai/Access";
import { SavedKeys } from "./SavedKeys";

export function ProviderKey({ provider }: { provider: Hosted }) {
  const { keys } = useKeys();
  const { status, busy, error, change } = keys[provider];
  const saved = status && status.state !== "missing";
  return (
    <div className="provider-key">
      <div className="setting">
        <div className="key-label">
          <strong>{messages.label(providers[provider])}</strong>
          {saved ? (
            <p role="status" className="key-saved">
              <Check />
              {messages.saved}
            </p>
          ) : status ? (
            <ProviderLink page={provider}>{messages.get}</ProviderLink>
          ) : (
            busy && <p role="status">{messages.checking}</p>
          )}
        </div>
        {status && <SavedKeys selected={provider} />}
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
