import { ArrowRight } from "lucide-react";
import { useEffect, useEffectEvent, useRef } from "react";
import { type Model, usesText } from "../conversation/partners";
import { useKeys } from "../openai/Access";
import { windows } from "../platform";
import { ProviderKey } from "../ui/ProviderKey";
import { useOnline } from "../ui/useOnline";

type Props = { model: Model; next: () => void };

export function KeySetup({ next, model }: Props) {
  const { status, busy, change } = useKeys().keys.openai;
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
        Your first call is a live conversation with OpenAI. You’ll need an API key and microphone
        access. API usage is billed separately from ChatGPT.
      </p>
      <div className="key-setup surface">
        <ProviderKey provider="openai" />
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
              Lisani saves your key in this device’s credential manager. Saving it makes no paid
              request.
            </p>
          </>
        ) : status ? (
          <p>
            When you start a call, OpenAI receives your scene.{" "}
            {usesText(model)
              ? "Only the transcript you approve is sent for each answer. Your audio stays on this device."
              : "Each recording you submit goes to OpenAI."}
          </p>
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
