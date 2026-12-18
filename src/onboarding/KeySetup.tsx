import { ArrowRight, Check } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ProviderLink } from "../conversation/ProviderLink";
import { type Model, usesTranscript } from "../conversation/partners";
import { messages } from "../i18n/messages";
import { onboarding } from "../i18n/Onboarding";
import { useI18n } from "../i18n/useI18n";
import { useOpenAIKey } from "../openai/Access";
import { useNotice } from "../ui/Notices";

type Props = { model: Model; next: () => void };

export function KeySetup({ next, model }: Props) {
  const { language, actions, sharing, keyMessages, explain } = useI18n();
  const { status, busy, error, change } = useOpenAIKey();
  const notify = useNotice();
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [filled, setFilled] = useState(false);
  const [saving, setSaving] = useState(false);
  const inspect = useEffectEvent(() => {
    if (!status && !busy) void change("inspect");
  });
  useEffect(() => inspect(), []);

  async function submit() {
    if (busy || saving || !status) return;
    if (status.state === "missing") {
      const field = input.current;
      if (!field?.value.trim()) return;
      // Keep the credential out of React state and clear it before waiting for the OS.
      const saved = change({ key: field.value.trim() });
      field.value = "";
      setFilled(false);
      setSaving(true);
      if (!(await saved)) {
        setSaving(false);
        return;
      }
      if (form.current) notify({ id: "key", message: (lang) => messages[lang].keyMessages.saved });
    } else if (status.state === "saved" && !(await change("restore"))) return;
    if (form.current) next();
  }

  const missing = status?.state === "missing" || saving;
  return (
    <form
      className="intro-form key-setup"
      ref={form}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {status ? (
        <>
          {missing ? (
            <input
              ref={input}
              className="intro-field"
              type="password"
              aria-label={keyMessages.label}
              placeholder={keyMessages.label}
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="none"
              dir="ltr"
              required
              readOnly={busy || saving}
              onInput={(event) => setFilled(!!event.currentTarget.value.trim())}
            />
          ) : (
            <div className="bar">
              <span className="flex items-center gap-2">
                <Check /> {onboarding[language].existing}
              </span>
              <button
                type="button"
                className="quiet"
                disabled={busy}
                onClick={() => change("replace")}
              >
                {keyMessages.replace}
              </button>
            </div>
          )}
          <p className="hint">{usesTranscript(model) ? sharing.transcript : sharing.voice}</p>
          {error && <p role="alert">{explain(error)}</p>}
          <div className="bar">
            <ProviderLink page="openai">{keyMessages.get}</ProviderLink>
            <button
              type="submit"
              className="intro-next"
              disabled={busy || saving || (missing && !filled)}
            >
              {actions.continue} <ArrowRight />
            </button>
          </div>
        </>
      ) : error ? (
        <>
          <p role="alert">{explain(error)}</p>
          <button type="button" className="intro-next" onClick={() => change("inspect")}>
            {keyMessages.retry}
          </button>
        </>
      ) : (
        <p role="status">{keyMessages.checking}</p>
      )}
    </form>
  );
}
