import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { mac } from "../platform";
import { Dialog } from "../ui/Dialog";
import { enterKey, failure, keyStatus, type Status, switchAccess } from "./client";
import { ModelCheck } from "./ModelCheck";

type Props = { enabled: boolean; english: boolean; onChange: (enabled: boolean) => void };

export function OpenAISettings({ enabled, english, onChange }: Props) {
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  async function toggle(next: boolean) {
    fail("");
    wait(true);
    try {
      await switchAccess(next, onChange);
    } catch (err) {
      fail(failure(err));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="openai-settings">
      <label className="setting">
        <span>
          Offer OpenAI transcription and coaching
          <span className="sub" id="openai-hint">
            {!english && "Set Speaking language to English to use these tools in practice. "}
            Use your own paid API access. Review each recording or text and the estimated charge
            before sending. Practice works offline with this off.
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label="Offer OpenAI transcription and coaching"
          aria-describedby="openai-hint"
          aria-checked={enabled}
          checked={enabled}
          disabled={busy}
          onChange={(event) => toggle(event.target.checked)}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {enabled && <KeySetup />}
    </div>
  );
}

function KeySetup() {
  const [status, setStatus] = useState<Status>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [replace, setReplace] = useState(false);
  const [remember, setRemember] = useState(false);
  const [remove, setRemove] = useState(false);

  useEffect(() => {
    let active = true;
    keyStatus().then(
      (next) => active && setStatus(next),
      (err) => active && fail(failure(err)),
    );
    return () => {
      active = false;
    };
  }, []);

  async function update(request: Promise<Status>) {
    fail("");
    wait(true);
    try {
      setStatus(await request);
      setReplace(false);
      setRemember(false);
    } catch (err) {
      fail(failure(err));
    } finally {
      wait(false);
      setRemove(false);
    }
  }

  const active = status && status.storage !== "none";
  return (
    <fieldset className="openai-key" disabled={busy}>
      {status && (
        <>
          {active && (
            <p role="status">
              {status.storage === "session"
                ? "Key in memory until you quit or switch this off."
                : "Using your Keychain entry. Choose Use saved key after restarting."}
            </p>
          )}
          {!active || replace ? (
            <>
              <p>
                Create a personal project key at <bdi>platform.openai.com/api-keys</bdi>. Enable
                only the requests you need. Adding a key sends nothing to OpenAI.
              </p>
              {mac && (
                <label className="openai-remember">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(event) => setRemember(event.target.checked)}
                  />
                  Remember in macOS Keychain
                </label>
              )}
              <div className="actions">
                <button
                  type="button"
                  className="secondary"
                  onClick={() => update(enterKey(remember))}
                >
                  {remember ? "Save in Keychain" : "Use key until I quit"}
                </button>
                {replace && (
                  <button
                    type="button"
                    className="quiet"
                    onClick={() => {
                      setReplace(false);
                      setRemember(false);
                      fail("");
                    }}
                  >
                    Cancel
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="actions">
              <button type="button" className="secondary" onClick={() => setReplace(true)}>
                Replace key
              </button>
              <button
                type="button"
                className="quiet"
                onClick={() => update(invoke("forget_openai_key", { saved: false }))}
              >
                {status.storage === "keychain" ? "Stop using key" : "Forget key"}
              </button>
            </div>
          )}
          {mac && (
            <div className="chips">
              {status.storage !== "keychain" && (
                <button
                  type="button"
                  className="link"
                  onClick={() => update(invoke("set_openai_key", { source: "keychain" }))}
                >
                  Use saved key
                </button>
              )}
              <button type="button" className="quiet" onClick={() => setRemove(true)}>
                Remove saved key
              </button>
            </div>
          )}
          {active && !replace && <ModelCheck key={status.revision} revision={status.revision} />}
          {!active && (
            <p className="hint">
              Already running the local transcription helper? Compare with OpenAI uses it when no
              key is active here. Coaching needs a key here.
            </p>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {remove && (
        <Dialog title="Remove the saved key?" locked={busy} onClose={() => setRemove(false)}>
          <p>
            Remove Lisani’s OpenAI key from Keychain and clear the active key from memory. This
            leaves the key valid at OpenAI.
          </p>
          <div className="actions">
            <button type="button" className="secondary" onClick={() => setRemove(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="primary danger"
              onClick={() => update(invoke("forget_openai_key", { saved: true }))}
            >
              Remove key
            </button>
          </div>
        </Dialog>
      )}
    </fieldset>
  );
}
