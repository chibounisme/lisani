import { KeyRound } from "lucide-react";
import { useState } from "react";
import { mac } from "../platform";
import { Dialog } from "../ui/Dialog";
import { useAccess } from "./Access";
import { ModelCheck } from "./ModelCheck";

const vault = mac ? "Keychain" : "your system key store";

export function ConnectKey({
  section = "review",
}: {
  section?: "review" | "settings" | "replace";
}) {
  const { change, busy, error } = useAccess();
  return (
    <fieldset className="openai-key" disabled={busy}>
      <p>
        Create a key at <bdi>platform.openai.com/api-keys</bdi>. Saving it connects this app on
        future launches.
      </p>
      <div className="actions">
        <button type="button" className="primary" onClick={() => change("save")}>
          <KeyRound />
          {mac ? "Save in Keychain" : "Save securely"}
        </button>
        <button type="button" className="secondary" onClick={() => change("session")}>
          Use key until I quit
        </button>
        {section === "review" && (
          <button type="button" className="link" onClick={() => change("restore")}>
            Use saved key
          </button>
        )}
      </div>
      {section !== "replace" && error && <p role="alert">{error}</p>}
    </fieldset>
  );
}

export function OpenAISettings() {
  const { enabled, english, status, busy, error, change } = useAccess();
  const [remove, ask] = useState(false);
  const active = status && status.storage !== "none";
  const saved = status?.storage === "keychain";
  const removeKey = (
    <button type="button" className="quiet remove-key" disabled={busy} onClick={() => ask(true)}>
      Remove saved key
    </button>
  );
  return (
    <div className="openai-settings">
      <label className="setting">
        <span>
          Use OpenAI
          <span className="sub" id="openai-hint">
            {!english && "Set Speaking language to English to use coaching. "}
            OpenAI bills your account. Review what you send and the estimated cost each time.
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label="Use OpenAI"
          aria-describedby="openai-hint"
          aria-checked={enabled}
          checked={enabled}
          disabled={busy}
          onChange={(e) => change(e.target.checked ? "enable" : "disable")}
        />
      </label>
      {enabled && (
        <>
          {active ? (
            <fieldset className="openai-key" disabled={busy}>
              <div className="bar">
                <p role="status">
                  {saved ? `Saved in ${vault}.` : "Key in memory until you quit."}
                </p>
                <button type="button" className="quiet" onClick={() => change("forget")}>
                  {saved ? "Stop using key" : "Forget key"}
                </button>
              </div>
              <details>
                <summary>Replace key</summary>
                <ConnectKey section="replace" />
              </details>
              <details>
                <summary>Check access</summary>
                <ModelCheck key={status.revision} revision={status.revision} />
              </details>
              {error && <p role="alert">{error}</p>}
            </fieldset>
          ) : (
            <ConnectKey section="settings" />
          )}
          {saved ? (
            removeKey
          ) : (
            <details className="openai-key">
              <summary>Saved key</summary>
              <div className="actions">
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => change("restore")}
                >
                  Use saved key
                </button>
                {removeKey}
              </div>
            </details>
          )}
        </>
      )}
      {remove && (
        <Dialog title="Remove saved key?" locked={busy} onClose={() => ask(false)}>
          <p>
            Remove Lisani’s key from {vault} and clear the active key. It will still work at OpenAI.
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
    </div>
  );
}
