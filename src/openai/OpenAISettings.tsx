import type { Options } from "../conversation/partners";
import { ProviderKey } from "../ui/ProviderKey";
import { useKeys } from "./Access";
import { ModelCheck } from "./ModelCheck";

export function OpenAISettings({ settings, update }: Options) {
  const { status, busy } = useKeys().keys.openai;
  return (
    <div className="openai-settings">
      <label className="setting">
        <span>
          Use OpenAI
          <span className="sub" id="openai-hint">
            {!settings.english && "Enable English transcripts to use coaching. "}
            Review each request and its estimated cost before sending.
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label="Use OpenAI"
          aria-describedby="openai-hint"
          aria-checked={settings.provider}
          checked={settings.provider}
          onChange={(event) => update({ provider: event.target.checked })}
        />
      </label>
      {settings.provider && (
        <>
          <ProviderKey provider="openai" />
          {status?.state === "ready" && (
            <details className="model-check">
              <summary>Check access</summary>
              <fieldset disabled={busy}>
                <ModelCheck key={status.revision} revision={status.revision} />
              </fieldset>
            </details>
          )}
        </>
      )}
    </div>
  );
}
