import { ArrowRight } from "lucide-react";
import { useEffect, useEffectEvent, useRef } from "react";
import { type Model, usesTranscript } from "../conversation/partners";
import { sharing } from "../i18n/messages";
import { useOpenAIKey } from "../openai/Access";
import { windows } from "../platform";
import { ProviderKey } from "../ui/ProviderKey";
import { useOnline } from "../ui/useOnline";

type Props = { model: Model; next: () => void };

export function KeySetup({ next, model }: Props) {
  const { status, busy, change } = useOpenAIKey();
  const online = useOnline();
  const button = useRef<HTMLButtonElement>(null);
  const inspect = useEffectEvent(() => {
    if (!status && !busy) void change("inspect");
  });
  useEffect(() => inspect(), []);

  async function enable() {
    if (busy || !status || status.state === "missing") return;
    if (status.state === "saved" && !(await change("restore"))) return;
    if (button.current) next();
  }

  return (
    <>
      <p className="intro-copy">
        Calls need a microphone and an API key. OpenAI bills API usage separately from ChatGPT.
      </p>
      <div className="key-setup surface">
        <ProviderKey />
        {status?.state === "missing" ? (
          <>
            <details>
              <summary>I need an API key</summary>
              <ol>
                <li>
                  Choose <strong>Get an API key</strong> and sign in to the OpenAI platform.
                </li>
                <li>
                  Check API billing or credits. Create a secret key for your project and copy it
                  while it’s visible.
                </li>
                <li>
                  Return here, choose <strong>Add key</strong> and paste it into the{" "}
                  {windows ? "Password field" : "system prompt"}.
                </li>
              </ol>
            </details>
            <p className="hint">
              Your key stays in this device’s credential manager. Saving it is free.
            </p>
          </>
        ) : status ? (
          <p>{usesTranscript(model) ? sharing.transcript : sharing.voice}</p>
        ) : null}
        {!online && <p role="status">Reconnect to create a key or start a call.</p>}
      </div>
      {status && status.state !== "missing" && (
        <button
          ref={button}
          type="button"
          className="primary prominent"
          disabled={busy}
          onClick={enable}
        >
          Use OpenAI <ArrowRight />
        </button>
      )}
    </>
  );
}
