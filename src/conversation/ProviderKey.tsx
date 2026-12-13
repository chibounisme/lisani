import { KeyRound } from "lucide-react";
import { useState } from "react";
import { type KeyAccess, useAccess, useNativeKey } from "../openai/Access";
import { mac } from "../platform";
import { Dialog } from "../ui/Dialog";
import { ProviderLink } from "./ProviderLink";
import { type Hosted, type Options, type Provider, providers } from "./partners";

const vault = mac ? "Keychain" : "your system key store";

export function useProviderKey(provider: Provider, options: Options): KeyAccess {
  const openai = useAccess().conversation;
  const other = useNativeKey(
    provider === "gemini" || provider === "openrouter" ? provider : null,
    options,
  );
  return provider === "openai" ? openai : other;
}

export function ProviderKey({ provider, access }: { provider: Hosted; access: KeyAccess }) {
  const { status, busy, error, change } = access;
  const [remove, ask] = useState(false);
  const active = status && status.storage !== "none";
  const saved = status?.storage === "keychain";
  const name = providers[provider];
  const entry = (
    <div className="openai-key">
      <div className="setting">
        <div>
          {!active && <strong>{name} API key</strong>}
          <p>Enter your key in the secure system prompt. Save it to reconnect automatically.</p>
        </div>
        <ProviderLink page={provider}>Create API key</ProviderLink>
      </div>
      <div className="actions">
        <button type="button" className="secondary" onClick={() => change("save")}>
          <KeyRound />
          {mac ? "Save in Keychain" : "Save securely"}
        </button>
        <button type="button" className="quiet" onClick={() => change("session")}>
          Use key until I quit
        </button>
      </div>
    </div>
  );
  const removeKey = (
    <button type="button" className="quiet remove-key" onClick={() => ask(true)}>
      Remove saved key
    </button>
  );
  return (
    <>
      <fieldset className="openai-key" aria-label={`${name} key`} disabled={busy}>
        {active ? (
          <>
            <div className="setting">
              <div>
                <strong>{name} API key</strong>
                <p role="status">
                  {saved ? `Saved in ${vault}.` : "Key in memory until you quit."}
                </p>
                {provider === "openai" && <p>Coaching uses this key when you turn it on.</p>}
              </div>
              <button type="button" className="quiet" onClick={() => change("forget")}>
                {saved ? "Stop using key" : "Forget key"}
              </button>
            </div>
            <details key={status.revision}>
              <summary>Replace key</summary>
              {entry}
            </details>
          </>
        ) : (
          entry
        )}
        {saved ? (
          <div className="actions">{removeKey}</div>
        ) : (
          <details>
            <summary>Saved key</summary>
            <div className="actions">
              <button type="button" className="secondary" onClick={() => change("restore")}>
                Use saved key
              </button>
              {removeKey}
            </div>
          </details>
        )}
        {busy && <p role="status">{status ? "Updating key…" : "Checking key storage…"}</p>}
        {error && <p role="alert">{error}</p>}
      </fieldset>
      {remove && (
        <Dialog title="Remove saved key?" locked={busy} onClose={() => ask(false)}>
          <p>
            Remove Lisani’s {name} key from {vault} and clear the active key.
            {provider === "openai" && " This also disconnects the key for coaching."} It will still
            work at {name}.
          </p>
          <div className="actions">
            <button type="button" className="secondary" disabled={busy} onClick={() => ask(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="primary danger"
              disabled={busy}
              onClick={async () => {
                await change("delete");
                ask(false);
              }}
            >
              Remove key
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
