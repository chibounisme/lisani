import { Check } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ProviderLink } from "../conversation/ProviderLink";
import { messages } from "../i18n/messages";
import { onboarding } from "../i18n/Onboarding";
import { useI18n } from "../i18n/useI18n";
import { useProviderAccess } from "../openai/Access";
import { Button } from "../ui/Button";
import { useNotice } from "../ui/Notices";

type Props = { next: () => void };

export function KeySetup({ next }: Props) {
  const { language, sharing, keyMessages, explain } = useI18n();
  const { provider, status, busy, error, change } = useProviderAccess();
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
              aria-label={keyMessages.label(provider.name)}
              placeholder={keyMessages.label(provider.name)}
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
                <Check /> {onboarding[language].existing(provider.name)}
              </span>
              <Button
                type="button"
                variant="quiet"
                disabled={busy}
                onClick={() => change("replace")}
              >
                {keyMessages.replace}
              </Button>
            </div>
          )}
          <p className="hint">{sharing.voice(provider.name)}</p>
          {error && <p role="alert">{explain(error)}</p>}
          <div className="bar">
            <ProviderLink page={provider.keysPage}>{keyMessages.get}</ProviderLink>
            <Button
              type="submit"
              variant="primary"
              disabled={busy || saving || (missing && !filled)}
            >
              {onboarding[language].connect}
            </Button>
          </div>
        </>
      ) : error ? (
        <>
          <p role="alert">{explain(error)}</p>
          <Button type="button" variant="primary" onClick={() => change("inspect")}>
            {keyMessages.retry}
          </Button>
        </>
      ) : (
        <p role="status">{keyMessages.checking}</p>
      )}
    </form>
  );
}
